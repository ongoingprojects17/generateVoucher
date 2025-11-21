import { openDB, DBSchema, IDBPDatabase } from 'idb';
import { Transaction } from '../types';

interface LoanSavingsDB extends DBSchema {
  transactions: {
    key: string;
    value: Transaction & { localId: string };
    indexes: { 'by-synced': boolean };
  };
  reports: {
    key: string;
    value: {
      type: 'balance-sheet' | 'profit-loss' | 'cashflow';
      data: any;
      timestamp: number;
    };
  };
}

class IndexedDBService {
  private db: IDBPDatabase<LoanSavingsDB> | null = null;

  async init(): Promise<void> {
    this.db = await openDB<LoanSavingsDB>('loan-savings-db', 1, {
      upgrade(db) {
        const transactionStore = db.createObjectStore('transactions', { keyPath: 'localId' });
        transactionStore.createIndex('by-synced', 'synced');
        
        db.createObjectStore('reports', { keyPath: 'type' });
      },
    });
  }

  async addTransaction(transaction: Omit<Transaction, 'transaction_id'>): Promise<string> {
    if (!this.db) await this.init();
    
    const localId = `local_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    const txn: Transaction & { localId: string } = {
      ...transaction,
      transaction_id: localId,
      localId,
      synced: false,
    };
    
    await this.db!.add('transactions', txn);
    return localId;
  }

  async getUnsyncedTransactions(): Promise<(Transaction & { localId: string })[]> {
    if (!this.db) await this.init();
    
    const index = this.db!.transaction('transactions').store.index('by-synced');
    return await index.getAll(false);
  }

  async markTransactionSynced(localId: string, remoteId: string): Promise<void> {
    if (!this.db) await this.init();
    
    const txn = await this.db!.get('transactions', localId);
    if (txn) {
      txn.synced = true;
      txn.transaction_id = remoteId;
      await this.db!.put('transactions', txn);
    }
  }

  async removeTransaction(localId: string): Promise<void> {
    if (!this.db) await this.init();
    await this.db!.delete('transactions', localId);
  }

  async cacheReport(type: 'balance-sheet' | 'profit-loss' | 'cashflow', data: any): Promise<void> {
    if (!this.db) await this.init();
    
    await this.db!.put('reports', {
      type,
      data,
      timestamp: Date.now(),
    });
  }

  async getCachedReport(type: 'balance-sheet' | 'profit-loss' | 'cashflow'): Promise<any | null> {
    if (!this.db) await this.init();
    
    const report = await this.db!.get('reports', type);
    if (!report) return null;
    
    const age = Date.now() - report.timestamp;
    if (age > 5 * 60 * 1000) return null;
    
    return report.data;
  }
}

export const indexedDBService = new IndexedDBService();
