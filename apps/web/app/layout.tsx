import type { Metadata } from 'next';
import Link from 'next/link';
import './radar.css';

export const metadata: Metadata = { title: '模型雷达', description: '英合双站模型、报价与采集记录' };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="zh-CN"><body>
    <header className="topbar"><div className="shell header-row"><Link className="brand" href="/">模型雷达</Link>
      <nav aria-label="主导航"><Link href="/">模型目录</Link><Link href="/?view=audit">运行与事件</Link></nav>
    </div></header>
    <main className="shell">{children}</main>
  </body></html>;
}
