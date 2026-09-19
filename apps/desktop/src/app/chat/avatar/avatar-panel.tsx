import { useStore } from '@nanostores/react'
import { lazy, Suspense } from 'react'

import { Button } from '@/components/ui/button'
import { Tip } from '@/components/ui/tooltip'
import { Avatar3d } from '@/lib/icons'
import { cn } from '@/lib/utils'
import { $avatarEnabled, setAvatarEnabled } from '@/store/avatar'

import { ACTIVE_ICON_BTN, GHOST_ICON_BTN } from '../composer/control-classes'

// `three` (~600KB+) only loads once a user actually enables the avatar —
// same lazy-chunk treatment as the vendor-avatar vite chunk this pairs with.
const NovaViewer = lazy(() => import('./nova-viewer').then(mod => ({ default: mod.NovaViewer })))

/**
 * Toggleable Nova avatar overlay. Deliberately NOT wired into the
 * composer's controls.tsx prop chain (that component threads a lot of
 * state through many call sites and tests) — a self-contained floating
 * affordance over the chat surface is lower-risk for the same effect: one
 * click to show/hide the avatar while it lip-syncs spoken replies.
 */
export function AvatarPanel() {
  const enabled = useStore($avatarEnabled)

  return (
    <div className="pointer-events-none absolute right-3 bottom-3 z-20 flex flex-col items-end gap-2">
      {enabled && (
        <div className="pointer-events-auto h-[280px] w-[220px] overflow-hidden rounded-lg bg-(--ui-bg-secondary) shadow-md">
          <Suspense fallback={null}>
            <NovaViewer />
          </Suspense>
        </div>
      )}
      <Tip label={enabled ? 'Hide avatar' : 'Show avatar'} placement="control">
        <Button
          aria-pressed={enabled}
          className={cn('pointer-events-auto', GHOST_ICON_BTN, enabled && ACTIVE_ICON_BTN)}
          onClick={() => setAvatarEnabled(!enabled)}
          size="icon-sm"
          variant="ghost"
        >
          <Avatar3d />
        </Button>
      </Tip>
    </div>
  )
}
