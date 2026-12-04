// SPDX-License-Identifier: AGPL-3.0-only
"use client";
//
// /<locale>/ui: the component gallery (web/components/ui/gallery). Shown in development, in builds
// made with NEXT_PUBLIC_XS_UI_GALLERY=1 (tests, the static export), and to signed-in administrators.
// Not linked anywhere for normal users.
import { Gallery } from "@/components/ui/gallery/gallery";
import { EmptyState } from "@/components/ui/empty-state";
import { useStalwartAdmin } from "@/hooks/use-stalwart-admin";

const OPEN = process.env.NODE_ENV !== "production" || process.env.NEXT_PUBLIC_XS_UI_GALLERY === "1";

function AdminGate() {
  const isAdmin = useStalwartAdmin();
  if (isAdmin) return <Gallery />;
  return (
    <div className="xs-root" style={{ padding: 48 }}>
      <EmptyState title="Component gallery" description="This page is for administrators. Sign in with an administrator account to see it." />
    </div>
  );
}

export default function UiGalleryPage() {
  return OPEN ? <Gallery /> : <AdminGate />;
}
