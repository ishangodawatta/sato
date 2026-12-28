/** @type {import('next').NextConfig} */
const nextConfig = {
  eslint: {
    // Kept enabled: the project has no ESLint dependency or configuration.
    ignoreDuringBuilds: true,
  },
  images: {
    unoptimized: true,
  },
}

export default nextConfig