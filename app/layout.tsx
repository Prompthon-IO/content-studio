import "./studio.css";
import "./channels.css";
export const metadata = {
  title: "Prompthon · Content Studio",
  robots: { index: false, follow: false },
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-Hans">
      <body>{children}</body>
    </html>
  );
}
