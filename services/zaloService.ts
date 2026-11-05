import axios from 'axios';
import { errMessage, recordTaskEvent } from './systemEvents';

const ZALO_API_URL = 'https://openapi.zalo.me/v2.0/oa/message';

function getZaloConfig(): { token: string; userId: string } {
  const token = process.env.ZALO_OA_ACCESS_TOKEN;
  const userId = process.env.ZALO_FOLLOWER_ID;
  if (!token || !userId) {
    throw new Error('Zalo chưa được cấu hình. Vui lòng thiết lập ZALO_OA_ACCESS_TOKEN và ZALO_FOLLOWER_ID');
  }
  return { token, userId };
}

export function isZaloConfigured(): boolean {
  return !!(process.env.ZALO_OA_ACCESS_TOKEN && process.env.ZALO_FOLLOWER_ID);
}

export async function sendZaloMessage(text: string): Promise<void> {
  if (!isZaloConfigured()) {
    console.warn('Zalo chưa được cấu hình, bỏ qua gửi tin nhắn');
    return; // Chưa cấu hình — bỏ qua, không throw
  }
  
  const config = getZaloConfig();

  try {
    const res = await axios.post(
      ZALO_API_URL,
      {
        recipient: { user_id: config.userId },
        message: { text },
      },
      {
        headers: {
          'access_token': config.token,
          'Content-Type': 'application/json',
        },
      }
    );
    // Zalo thường trả HTTP 200 kèm { error: <số khác 0>, message } khi mã hết hạn / sai người nhận.
    // Chỉ GHI SỔ để đèn trên Sơ đồ hệ thống đổi màu — không ném lỗi, giữ nguyên hành vi cũ của nơi gọi.
    const body = res?.data as { error?: unknown; message?: unknown } | undefined;
    if (body && typeof body.error === 'number' && body.error !== 0) {
      recordTaskEvent('svc-zalo', 'error', `Zalo từ chối (mã ${body.error}): ${String(body.message ?? '')}`, { error: body.error, message: body.message });
    } else {
      recordTaskEvent('svc-zalo', 'ok');
    }
  } catch (e) {
    recordTaskEvent('svc-zalo', 'error', errMessage(e));
    throw e;
  }
}

export function formatEodZaloMessage(date: string, summary: string): string {
  // Strip markdown for plain text Zalo
  const clean = summary
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/^#{1,3}\s*/gm, '')
    .replace(/^[-•]\s*/gm, '• ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return `📊 BÁO CÁO CUỐI NGÀY ${date}\n\n${clean}\n\n— CFO Brain 4.0`;
}

export function formatAlertZaloMessage(alerts: Array<{ title: string; message: string; severity: string }>): string {
  const critical = alerts.filter(a => a.severity === 'critical');
  const warning = alerts.filter(a => a.severity === 'warning');
  const lines: string[] = ['🚨 CẢNH BÁO TỰ ĐỘNG — CFO Brain 4.0\n'];
  if (critical.length > 0) {
    lines.push('⛔ NGHIÊM TRỌNG:');
    critical.forEach(a => lines.push(`• ${a.title}: ${a.message}`));
  }
  if (warning.length > 0) {
    lines.push('\n⚠️ CẦN CHÚ Ý:');
    warning.forEach(a => lines.push(`• ${a.title}: ${a.message}`));
  }
  return lines.join('\n');
}
