import type { NextConfig } from 'next';

const config: NextConfig = {
  devIndicators: false,
  serverExternalPackages: ['@modelcontextprotocol/sdk'],
};
export default config;
