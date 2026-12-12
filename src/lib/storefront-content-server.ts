import "server-only";

import demoStorefrontData from "@/data/demo-storefront.json";
import { getBackendMode } from "@/lib/backend-mode";
import {
  validateStorefrontContent,
  type StorefrontContent,
} from "@/lib/storefront-content";
import { BUSINESS_WHATSAPP_NUMBER } from "@/lib/whatsapp-order";

const BUSINESS_CONTACT = {
  phone: "+94 76 41 32 650",
  phoneHref: "tel:+94764132650",
  email: "primezorasolution@gmail.com",
  emailHref: "mailto:primezorasolution@gmail.com",
  address: "Ehaliyagoda, Sri Lanka",
  addressHref: "https://maps.google.com/?q=Ehaliyagoda,+Sri+Lanka",
  facebookHref:
    "https://www.facebook.com/profile.php?id=61592915424823&mibextid=ZbWKwL",
  whatsappHref: `https://wa.me/${BUSINESS_WHATSAPP_NUMBER}`,
} as const;

const fallbackContent = demoStorefrontData as StorefrontContent;

export async function getStorefrontContent(): Promise<StorefrontContent> {
  let content = fallbackContent;
  if (getBackendMode() === "live") {
    const { prisma } = await import("@/lib/prisma");
    const setting = await prisma.storefrontSetting.findUnique({
      where: { key: "content" },
      select: { value: true },
    });
    if (setting) {
      if (!validateStorefrontContent(setting.value)) {
        throw new Error("Stored storefront content is invalid.");
      }
      content = setting.value;
    }
  }

  return {
    ...content,
    contact: {
      ...content.contact,
      phone: BUSINESS_CONTACT.phone,
      email: BUSINESS_CONTACT.email,
      address: BUSINESS_CONTACT.address,
    },
    footer: {
      ...content.footer,
      phone: BUSINESS_CONTACT.phone,
      phoneHref: BUSINESS_CONTACT.phoneHref,
      email: BUSINESS_CONTACT.email,
      emailHref: BUSINESS_CONTACT.emailHref,
      address: BUSINESS_CONTACT.address,
      addressHref: BUSINESS_CONTACT.addressHref,
      socials: content.footer.socials.map((social) => {
        if (social.icon === "Facebook") {
          return { ...social, href: BUSINESS_CONTACT.facebookHref };
        }
        if (social.icon === "WhatsApp") {
          return { ...social, href: BUSINESS_CONTACT.whatsappHref };
        }
        if (social.icon === "Email") {
          return { ...social, href: BUSINESS_CONTACT.emailHref };
        }
        return social;
      }),
    },
  };
}

export async function getStorefrontAnnouncements(): Promise<string[]> {
  if (getBackendMode() === "demo") return [];

  const { prisma } = await import("@/lib/prisma");
  const setting = await prisma.storefrontSetting.findUnique({
    where: { key: "announcements" },
    select: { value: true },
  });
  if (!setting) return [];
  if (
    !Array.isArray(setting.value) ||
    setting.value.length > 100 ||
    !setting.value.every(
      (item) =>
        typeof item === "string" &&
        item.trim().length > 0 &&
        item.trim().length <= 300
    )
  ) {
    throw new Error("Stored storefront announcements are invalid.");
  }
  return setting.value.map((item) => {
    if (typeof item !== "string") {
      throw new Error("Stored storefront announcements are invalid.");
    }
    return item;
  });
}
