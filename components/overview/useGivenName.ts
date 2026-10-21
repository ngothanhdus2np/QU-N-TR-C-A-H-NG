import { useMyDisplayName } from '../../services/displayName';

/** Tên hiển thị của tài khoản đang đăng nhập (rỗng khi chưa có). Dùng để chào "Chào buổi chiều, Du". */
export function useDisplayName(): string {
  return useMyDisplayName();
}
