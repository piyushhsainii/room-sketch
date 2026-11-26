import type { Metadata } from 'next';
import { inter } from '@/app/fonts/inter';
import { McpDocs } from './mcp-docs';
import './docs.css';

export const metadata: Metadata = {
  title: 'MCP documentation',
  description: 'Set up RoomSketch MCP with Codex, Claude Code, Claude.ai or ChatGPT. Copy setup commands and prompts, explore design use cases, and browse available tools.',
  alternates: { canonical: '/docs/mcp' },
  openGraph: { title: 'RoomSketch MCP · Design through conversation', description: 'Your floor plans, connected to your assistant. Get started with CLI and local plugin guides.', url: '/docs/mcp' },
};

export default function McpDocumentationPage() {
  return <div className={`mcp-docs ${inter.variable}`}><McpDocs /></div>;
}
