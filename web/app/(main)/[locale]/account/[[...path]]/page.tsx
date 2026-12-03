// SPDX-License-Identifier: AGPL-3.0-only
//
// XploreSuite: /<locale>/account/... is the account console (the admin console in account mode)
// (web/admin). Its own paths below this route are read from the address bar by
// the console's router (web/admin/lib/router.tsx), so the static Lite export
// prerenders only the bare route, like every surface (lib/lite-static-params.ts);
// the server build keeps the route dynamic (`undefined` = no export).
import { AdminSurface } from "@admin/AdminSurface";
import { IS_LITE } from "@/lib/lite";

export const generateStaticParams = IS_LITE ? () => [{ path: [] as string[] }] : undefined;

export default async function AccountRoute({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  return <AdminSurface mode="account" locale={locale} />;
}
