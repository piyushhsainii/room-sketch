import { inter } from '@/app/fonts/inter';
import { BrandHeader } from '../brand-header';
import { CustomApproval } from './custom-approval';
import '../../docs/mcp/docs.css';

export const metadata = { title: 'Review a custom object', robots: { index: false, follow: false }, referrer: 'no-referrer' };

export default function CustomObjectApprovalPage() {
  return <div className={`mcp-docs ${inter.variable}`}>
    <BrandHeader label="Custom objects" />
    <main className="mcp-connect-wrap mcp-authorize-wrap">
      <section className="mcp-connect-card">
        <h1>Review a custom object</h1>
        <CustomApproval />
      </section>
    </main>
  </div>;
}
