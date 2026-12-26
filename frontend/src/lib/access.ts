// Account access (multi-user phase M2): the signed-in user, invites,
// password-reset links, password change and "sign out everywhere".
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api } from "./api";

/** Must match the backend's PASSWORD_MIN_LENGTH. */
export const PASSWORD_MIN_LENGTH = 10;

export type LinkStatus = "pending" | "used" | "expired" | "revoked";

export interface Me {
  id: number;
  email: string;
  name: string;
  is_admin: boolean;
}

export interface AdminUser {
  id: number;
  name: string;
  email: string;
  is_admin: boolean;
  created_at: string;
}

export interface Invite {
  id: number;
  email: string | null;
  name: string;
  status: LinkStatus;
  created_at: string;
  expires_at: string;
  used_at: string | null;
  used_by_email: string | null;
}

export interface PasswordReset {
  id: number;
  user_id: number;
  user_email: string;
  status: LinkStatus;
  created_at: string;
  expires_at: string;
  used_at: string | null;
}

interface TokenResponse {
  access_token: string;
}

/** A client-side check before sending a new password. Returns a translation
 *  key ("errors.passwordMin" needs `{ min: PASSWORD_MIN_LENGTH }`), or null. */
export function passwordProblem(
  password: string,
  confirm: string,
): "errors.passwordMin" | "errors.passwordMax" | "errors.passwordMismatch" | null {
  if (password.length < PASSWORD_MIN_LENGTH) return "errors.passwordMin";
  if (new TextEncoder().encode(password).length > 72)
    return "errors.passwordMax";
  if (password !== confirm) return "errors.passwordMismatch";
  return null;
}

/** The full URL for a link path the API returned ("/invite/…"). */
export function linkUrl(path: string): string {
  return `${window.location.origin}${path}`;
}

// ------------------------------------------------------------------- me

export function useMe() {
  return useQuery({
    queryKey: ["me"],
    queryFn: () => api<Me>("/api/auth/me"),
    staleTime: 5 * 60 * 1000,
  });
}

export function useUpdateName() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (name: string) =>
      api<Me>("/api/auth/me", {
        method: "PATCH",
        body: JSON.stringify({ name }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["me"] });
      // Own transfers are recognised by this name.
      qc.invalidateQueries({ queryKey: ["review-queue"] });
    },
  });
}

export function useChangePassword() {
  return useMutation({
    mutationFn: (body: { current_password: string; new_password: string }) =>
      api<TokenResponse>("/api/auth/password", {
        method: "POST",
        body: JSON.stringify(body),
      }),
  });
}

/** Delete every row of mine (keeps the login). Everything cached is stale
 *  afterwards, so the whole query cache is dropped. */
export function useResetData() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { current_password: string; keep_categories: boolean }) =>
      api<{ deleted: Record<string, number> }>("/api/auth/reset-data", {
        method: "POST",
        body: JSON.stringify(body),
      }),
    onSuccess: () => qc.resetQueries(),
  });
}

export function useLogoutEverywhere() {
  return useMutation({
    mutationFn: () => api<void>("/api/auth/logout-all", { method: "POST" }),
  });
}

// ---------------------------------------------------------------- admin

export function useAdminUsers() {
  return useQuery({
    queryKey: ["admin", "users"],
    queryFn: () => api<AdminUser[]>("/api/admin/users"),
  });
}

export function useInvites() {
  return useQuery({
    queryKey: ["admin", "invites"],
    queryFn: () => api<Invite[]>("/api/admin/invites"),
  });
}

export function useCreateInvite() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: {
      name: string;
      email: string | null;
      expires_in_days: number;
    }) =>
      api<{ invite: Invite; token: string; path: string }>("/api/admin/invites", {
        method: "POST",
        body: JSON.stringify(body),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin", "invites"] }),
  });
}

export function useRevokeInvite() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) =>
      api<Invite>(`/api/admin/invites/${id}/revoke`, { method: "POST" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin", "invites"] }),
  });
}

export function usePasswordResets() {
  return useQuery({
    queryKey: ["admin", "password-resets"],
    queryFn: () => api<PasswordReset[]>("/api/admin/password-resets"),
  });
}

export function useCreatePasswordReset() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (userId: number) =>
      api<{ reset: PasswordReset; token: string; path: string }>(
        `/api/admin/users/${userId}/password-reset`,
        { method: "POST" },
      ),
    onSuccess: () =>
      qc.invalidateQueries({ queryKey: ["admin", "password-resets"] }),
  });
}

export function useRevokePasswordReset() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) =>
      api<PasswordReset>(`/api/admin/password-resets/${id}/revoke`, {
        method: "POST",
      }),
    onSuccess: () =>
      qc.invalidateQueries({ queryKey: ["admin", "password-resets"] }),
  });
}

// --------------------------------------------------------- public links

export interface InviteInfo {
  email: string | null;
  name: string;
  expires_at: string;
}

export interface ResetInfo {
  email: string;
  expires_at: string;
}

export function useInviteInfo(token: string) {
  return useQuery({
    queryKey: ["link", "invite", token],
    queryFn: () =>
      api<InviteInfo>("/api/auth/invite/check", {
        method: "POST",
        body: JSON.stringify({ token }),
      }),
    retry: false,
    staleTime: Infinity,
    // The page itself explains a dead link; no toast on top of it.
    meta: { silent: true },
  });
}

export function useResetInfo(token: string) {
  return useQuery({
    queryKey: ["link", "reset", token],
    queryFn: () =>
      api<ResetInfo>("/api/auth/reset/check", {
        method: "POST",
        body: JSON.stringify({ token }),
      }),
    retry: false,
    staleTime: Infinity,
    // The page itself explains a dead link; no toast on top of it.
    meta: { silent: true },
  });
}

export function acceptInvite(body: {
  token: string;
  name: string;
  email: string;
  password: string;
}): Promise<TokenResponse> {
  return api<TokenResponse>("/api/auth/invite/accept", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function completeReset(body: {
  token: string;
  password: string;
}): Promise<TokenResponse> {
  return api<TokenResponse>("/api/auth/reset/complete", {
    method: "POST",
    body: JSON.stringify(body),
  });
}
