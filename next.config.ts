import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  images: {
    unoptimized: true,
  },
  async redirects() {
    return [
      {
        source: '/privacy',
        destination: 'https://tradesynclabs.vercel.app/privacy-policy',
        permanent: true,
      },
      {
        source: '/pp',
        destination: 'https://tradesynclabs.vercel.app/privacy-policy',
        permanent: true,
      },
      {
        source: '/terms',
        destination: 'https://tradesynclabs.vercel.app/terms-of-service',
        permanent: true,
      },
      {
        source: '/tos',
        destination: 'https://tradesynclabs.vercel.app/terms-of-service',
        permanent: true,
      },
    ];
  },
};

export default nextConfig;
