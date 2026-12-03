// SPDX-License-Identifier: AGPL-3.0-only
//
// XploreSuite: /<locale>/admin/... is the admin console
// (web/admin). Its own paths below this route are read from the address bar by
// the console's router (web/admin/lib/router.tsx), so the static Lite export
// prerenders only the bare route, like every surface (lib/lite-static-params.ts);
// the server build keeps the route dynamic (`undefined` = no export).
import { AdminSurface } from "@admin/AdminSurface";
import { IS_LITE } from "@/lib/lite";

export const generateStaticParams = IS_LITE ? () => [{ path: [] as string[] }] : undefined;

export default async function AdminRoute({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  return <AdminSurface mode="admin" locale={locale} />;
}
