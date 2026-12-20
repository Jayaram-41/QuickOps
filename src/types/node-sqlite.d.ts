declare module "node:sqlite" {
  export interface StatementResultingChanges {
    changes: number;
    lastInsertRowid: number | bigint;
  }

  export class StatementSync {
    run(...params: unknown[]): StatementResultingChanges;
    get(...params: unknown[]): unknown;
    all(...params: unknown[]): unknown[];
  }

  export class DatabaseSync {
    constructor(
      location: string,
      options?: { readOnly?: boolean; timeout?: number },
    );
    close(): void;
    exec(source: string): void;
    prepare(source: string): StatementSync;
  }
}
