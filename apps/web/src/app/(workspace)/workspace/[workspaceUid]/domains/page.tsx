'use client'

import { DomainRequestsSection } from '@/app/dashboard/workspace/components/DomainRequestsSection'
import { useUserStore } from '@shared-core/store/useUserStore'

// Superadmin only. The section lists requests from every workspace; it lives
// under a workspace URL only because that is where the admin pages are. The
// API checks the role too, so this gate is about what to render.
export default function WorkspaceDomainRequestsPage() {
  const currentUser = useUserStore(state => state.user)
  const isSuperAdmin = currentUser?.type === 'superadmin' && !currentUser?.impersonated

  return (
    <div className="h-full overflow-y-auto p-6">
      <div className="max-w-full mx-auto">
        {isSuperAdmin ? (
          <DomainRequestsSection />
        ) : (
          <div className="py-12 text-center text-sm text-gray-500">Only TreeMapper superadmins can review domain requests.</div>
        )}
      </div>
    </div>
  )
}
