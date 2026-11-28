/** @type {import('next').NextConfig} */
const nextConfig = {
  serverExternalPackages: ["exceljs"],
  experimental: { serverActions: { bodySizeLimit: "10mb" } },
};
export default nextConfig;
