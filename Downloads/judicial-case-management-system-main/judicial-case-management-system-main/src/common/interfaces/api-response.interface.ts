export interface ApiResponse<T = any> {
  success: boolean;
  message: string;
  statusCode: number;
  data?: T;
  errors?: string[] | Record<string, string[]>;
  timestamp: string;
  path?: string;
}

export interface PaginatedResponse<T> extends ApiResponse<T[]> {
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface ValidationErrorResponse extends ApiResponse {
  errors: Record<string, string[]>;
}

export interface LoginSuccessData {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  user: {
    id: string;
    email: string;
    firstName: string;
    lastName: string;
    fullName: string;
    role: string;
    status: string;
    employeeId?: string | null;
    department?: string | null;
    twoFactorEnabled: boolean;
    lastLoginAt?: Date | null;
  };
}
