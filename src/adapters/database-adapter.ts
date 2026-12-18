
export interface ConnectionTestResult {
  success: boolean;
  database: string;
  serverVersion: string;
  responseTimeMs: number;
}

export interface DatabaseAdapter {
  testConnection(): Promise<ConnectionTestResult>;
}
