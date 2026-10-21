import { useMyAccount } from '../../services/myAccount';

/** Tên gọi của tài khoản đang đăng nhập (rỗng khi chưa có). Dùng để chào "Chào buổi chiều, Du". */
export function useDisplayName(): string {
  const me = useMyAccount();
  return me.shortName;
}
