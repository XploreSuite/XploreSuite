// The name the UI uses when it speaks about the app itself ("Open links in
// XploreSuite Mail"). A branded deployment (APP_NAME) uses its own name; a stock
// install has the default "Webmail", so it says the brand's product name (brand/brand.json). (#1160)
import { XS_PRODUCT } from "@/components/xploresuite/xs-brand.generated";
export function productName(appName: string | undefined | null): string {
  const name = appName?.trim();
  return name && name !== 'Webmail' ? name : XS_PRODUCT;
}
