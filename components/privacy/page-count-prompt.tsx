import Link from "next/link";
import type { ProfileLocale } from "@/lib/profile-locales";
import { privacyCopy } from "@/lib/privacy/copy";
import { setPageCountChoice } from "@/lib/privacy/page-count-choice";
import styles from "./page-count-prompt.module.css";

const labels: Record<ProfileLocale, [string, string, string]> = {
  en: ["Allow optional page counts? We use the page path, source category and window size range. Your choice lasts 180 days.", "Accept", "Decline"],
  "zh-tw": ["同意統計瀏覽次數嗎？我們只使用頁面路徑、來源類別和視窗寬度區間。選擇會保留 180 天。", "同意", "拒絕"],
  "zh-cn": ["允许统计浏览次数吗？我们使用页面路径、来源类别和窗口宽度区间。选择会保留 180 天。", "允许", "拒绝"],
  ja: ["閲覧回数を集計してもよいですか？ページのパス、アクセス元の分類、ウィンドウ幅の区分を使います。選択は180日間保存されます。", "同意する", "拒否する"],
  ko: ["조회 수 집계를 허용하시겠어요? 페이지 경로, 유입 유형, 창 너비 구간을 사용합니다. 선택은 180일간 저장됩니다.", "동의", "거절"],
  th: ["ยินยอมให้นับยอดเข้าชมหรือไม่ เราใช้เส้นทางหน้า ประเภทแหล่งที่มา และช่วงความกว้างหน้าต่าง โดยจดจำตัวเลือกไว้ 180 วัน", "ยินยอม", "ปฏิเสธ"],
  vi: ["Bạn cho phép đếm lượt xem không? Chúng tôi dùng đường dẫn trang, nhóm nguồn truy cập và khoảng chiều rộng cửa sổ. Lựa chọn được lưu 180 ngày.", "Đồng ý", "Từ chối"],
  de: ["Seitenaufrufe zählen? Wir nutzen Seitenpfad, Zugriffsquelle als Kategorie und Fensterbreite als Größenklasse. Ihre Wahl gilt 180 Tage.", "Zustimmen", "Ablehnen"],
};

export default function PageCountPrompt({ locale }: { locale: ProfileLocale }) {
  const [question, accept, decline] = labels[locale];
  return (
    <aside lang={locale} className={styles.prompt} aria-labelledby="count-question" data-count-prompt>
      <p id="count-question">{question}</p>
      <div>
        <button type="button" onClick={() => setPageCountChoice(true)}>{accept}</button>
        <button type="button" onClick={() => setPageCountChoice(false)}>{decline}</button>
        <Link prefetch={false} href={`/${locale}/privacy/#page-counts`}>{privacyCopy[locale].settings}</Link>
      </div>
    </aside>
  );
}
