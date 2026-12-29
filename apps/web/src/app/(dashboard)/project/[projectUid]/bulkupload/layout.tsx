'use client'

import type { ReactNode } from 'react'
import { ProjectRoleGate } from '@/component/ProjectRoleGate'

// Covers both upload forms. Matches the server: only owners and admins may send
// a bulk upload.
export default function BulkUploadLayout({ children }: { children: ReactNode }) {
  return <ProjectRoleGate label="Bulk upload">{children}</ProjectRoleGate>
}
