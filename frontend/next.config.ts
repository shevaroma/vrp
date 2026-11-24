import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Memoizes components and hooks automatically; no manual useMemo/useCallback needed.
  reactCompiler: true,
};

export default nextConfig;
