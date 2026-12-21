import { apiClient } from "@/lib/api-client";
import type {
  Student,
  StudentLoginRequest,
  StudentProfileUpdate,
  StudentRegisterRequest,
  StudentTokenResponse,
} from "@/types/api";

const STUDENTS_BASE = "/api/v1/students";

export const authService = {
  registerStudent(payload: StudentRegisterRequest): Promise<Student> {
    return apiClient.post<Student>(`${STUDENTS_BASE}/register`, payload, {
      skipAuth: true,
    });
  },

  loginStudent(payload: StudentLoginRequest): Promise<StudentTokenResponse> {
    return apiClient.post<StudentTokenResponse>(
      `${STUDENTS_BASE}/login`,
      payload,
      { skipAuth: true }
    );
  },

  getMyProfile(token?: string): Promise<Student> {
    return apiClient.get<Student>(`${STUDENTS_BASE}/me`, { token });
  },

  updateMyProfile(
    payload: StudentProfileUpdate,
    token?: string
  ): Promise<Student> {
    return apiClient.patch<Student>(`${STUDENTS_BASE}/me`, payload, { token });
  },
};
