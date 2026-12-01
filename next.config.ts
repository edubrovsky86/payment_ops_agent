import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  // The React Compiler memoizes components and hooks, so code doesn't write useMemo, useCallback or memo by default.
  reactCompiler: true,
}

export default nextConfig
