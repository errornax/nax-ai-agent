import { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/storefront/", "/storefront/*"],
        disallow: ["/dashboard", "/admin/", "/api/", "/orders/", "/payments/", "/customers/", "/settings/", "/approvals/", "/agents/", "/office/", "/employees/", "/orders/", "/products/", "/supplier/", "/purchasing/", "/finance/", "/delivery/", "/audit/"],
      },
      {
        userAgent: "GPTBot",
        disallow: ["/"],
      },
      {
        userAgent: "CCBot",
        disallow: ["/"],
      },
    ],
    sitemap: "https://nax-five.vercel.app/sitemap.xml",
  };
}
