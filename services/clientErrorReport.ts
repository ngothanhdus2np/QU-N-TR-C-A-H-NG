/**
 * Máy bán hàng báo "có lỗi ở bước X" về iMac để lên đèn (SYSTEM-MAP giai đoạn 1).
 * BẮN RỒI QUÊN: không bao giờ ném lỗi, không bao giờ làm chậm hay chặn việc bán hàng.
 * Giới hạn: máy mất mạng thì báo cũng không gửi được.
 */
export type ClientReportTask = 'pos-customer-points';

export function reportClientError(task: ClientReportTask, error: unknown): void {
  try {
    const message = error instanceof Error ? error.message : typeof error === 'string' ? error : 'Lỗi không rõ';
    void import('./apiService')
      .then(m => m.getAuthHeaders())
      .then(headers =>
        fetch('/api/system/client-error', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...headers },
          body: JSON.stringify({ task, message: message.slice(0, 300) }),
        })
      )
      .catch(() => { /* nuốt: báo lỗi không được gây lỗi */ });
  } catch {
    /* nuốt */
  }
}
