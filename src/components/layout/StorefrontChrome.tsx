"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";

export function StorefrontChrome({
  header,
  footer,
  announcements = [],
  children,
}: {
  header: ReactNode;
  footer: ReactNode;
  announcements?: string[];
  children: ReactNode;
}) {
  const pathname = usePathname();
  if (pathname === "/admin" || pathname.startsWith("/admin/")) {
    return <>{children}</>;
  }
  if (
    pathname === "/login" ||
    pathname === "/register" ||
    pathname === "/forgot-password" ||
    pathname === "/reset-password"
  ) {
    return <>{children}</>;
  }

  return (
    <>
      {announcements.length > 0 && (
        <div className="border-b border-orange-500/20 bg-orange-500/[0.06] px-4 py-2 text-center">
          {announcements.map((announcement, index) => (
            <p
              key={`${index}-${announcement}`}
              className="text-[10px] leading-5 text-orange-200/85"
            >
              {announcement}
            </p>
          ))}
        </div>
      )}
      {header}
      <div key={pathname} className="storefront-route-motion">
        <span aria-hidden="true" className="storefront-route-motion__scan" />
        {children}
      </div>
      {footer}
    </>
  );
}
