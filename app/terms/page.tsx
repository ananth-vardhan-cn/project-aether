import type { Metadata } from "next";
import Link from "next/link";

import { siteConfig } from "@/lib/site-config";

export const metadata: Metadata = {
  title: "Terms of Service",
  description: `Terms of Service for ${siteConfig.name}. Read our terms governing your use of the platform, Studio, marketplace, and AI-powered generation features.`,
};

type TermsSection = {
  title: string;
  content: string[];
};

const effectiveDate = "April 7, 2025";
const supportEmail = siteConfig.supportEmail;

const termsSections: TermsSection[] = [
  {
    title: "1. Acceptance of Terms",
    content: [
      `By accessing or using ${siteConfig.name} ("Service", "Platform"), you agree to be bound by these Terms of Service ("Terms"). If you disagree with any part of these terms, you may not access the Service.`,
      `These Terms apply to all visitors, users, and others who access or use the Service, including free (Hobby) and paid (Pro) plan users.`,
    ],
  },
  {
    title: "2. Description of Service",
    content: [
      `${siteConfig.name} is a web-based platform that enables users to generate, edit, remix, publish, and export HTML-based website projects using AI-powered Studio tools.`,
      `The Service includes: (a) AI-powered website generation using managed model access, (b) a Studio workspace for editing and previewing projects, (c) a marketplace for browsing and remixing templates and components, (d) publishing capabilities for sharing projects publicly, and (e) export functionality for downloading project files.`,
    ],
  },
  {
    title: "3. Account Registration",
    content: [
      `To access certain features, you must create an account. You agree to provide accurate, current, and complete information during registration and to update such information to keep it accurate.`,
      `You are responsible for safeguarding your account credentials and for all activities that occur under your account. You must notify us immediately of any unauthorized use of your account.`,
      `We reserve the right to suspend or terminate accounts that violate these Terms or engage in fraudulent, abusive, or illegal activity.`,
    ],
  },
  {
    title: "4. AI-Generated Content",
    content: [
      `The Service uses AI models to generate website code and content based on your prompts. You acknowledge that AI-generated outputs may contain errors, inaccuracies, or unexpected results.`,
      `You are solely responsible for reviewing, testing, and validating any AI-generated content before publishing or deploying it. ${siteConfig.name} does not guarantee the accuracy, completeness, security, or fitness for any particular purpose of AI-generated outputs.`,
      `AI-generated content may occasionally produce code that resembles existing works. You are responsible for ensuring your use of generated content does not infringe third-party intellectual property rights.`,
    ],
  },
  {
    title: "5. User Content & Ownership",
    content: [
      `"User Content" includes prompts, uploaded files, project configurations, and any content you create or generate using the Service.`,
      `You retain ownership of your original prompts and inputs. For AI-generated outputs, you receive a license to use, modify, and distribute the generated content for personal and commercial purposes, subject to these Terms.`,
      `By publishing content to the marketplace or sharing projects publicly, you grant ${siteConfig.name} a non-exclusive, worldwide, royalty-free license to display, distribute, and promote that content within the Service.`,
      `You represent that you have all necessary rights to any content you upload or use with the Service and that such content does not violate any third-party rights or applicable laws.`,
    ],
  },
  {
    title: "6. Acceptable Use",
    content: [
      `You agree not to use the Service to: (a) generate, publish, or distribute illegal, harmful, threatening, abusive, harassing, defamatory, or otherwise objectionable content; (b) impersonate any person or entity; (c) upload malware, viruses, or malicious code; (d) attempt to gain unauthorized access to the Service or its systems; (e) interfere with or disrupt the Service or servers; (f) scrape, harvest, or collect user data without consent; (g) use the Service for spam, phishing, or fraudulent purposes.`,
      `We reserve the right to remove any content that violates these Terms and to suspend or terminate accounts engaged in prohibited activities.`,
    ],
  },
  {
    title: "7. Plans, Billing & Payments",
    content: [
      `${siteConfig.name} offers free (Hobby) and paid (Pro) plans with different usage limits and features. Current plan details and pricing are available on our Pricing page.`,
      `Paid subscriptions are billed through Razorpay. By subscribing to a paid plan, you authorize us to charge your payment method on a recurring basis until you cancel.`,
      `You may cancel your subscription at any time. Cancellation takes effect at the end of the current billing period. We do not provide refunds for partial billing periods unless required by applicable law.`,
      `We reserve the right to modify pricing with reasonable notice. Continued use of the Service after price changes constitutes acceptance of the new pricing.`,
    ],
  },
  {
    title: "8. Usage Limits & Fair Use",
    content: [
      `Each plan includes specific limits on generations, projects, and other features. These limits are designed to ensure fair access for all users.`,
      `Attempting to circumvent usage limits, creating multiple accounts to exceed limits, or engaging in excessive automated usage may result in account suspension or termination.`,
      `We reserve the right to throttle or restrict access to users who place unusual load on the Service or use it in ways that negatively impact other users.`,
    ],
  },
  {
    title: "9. Marketplace & Templates",
    content: [
      `The marketplace allows users to browse, remix, and share templates and components. When you remix a template, you create an independent copy in your workspace.`,
      `Some templates may be marked as non-remixable, Pro-only, or private by their creators. You agree to respect these restrictions.`,
      `If you publish templates to the marketplace, you represent that you have the right to share that content and grant others permission to remix it (unless you disable remixing).`,
    ],
  },
  {
    title: "10. Intellectual Property",
    content: [
      `The Service, including its original content, features, and functionality (excluding User Content), is owned by ${siteConfig.name} and protected by copyright, trademark, and other intellectual property laws.`,
      `Our name, logo, and brand elements are trademarks of ${siteConfig.name}. You may not use these marks without our prior written consent.`,
      `The Service incorporates open-source software and third-party libraries. Your use of such components is subject to their respective licenses.`,
    ],
  },
  {
    title: "11. Third-Party Services",
    content: [
      `The Service integrates with third-party services including AI model providers, payment processors (Razorpay), and authentication providers. Your use of these services is subject to their respective terms and privacy policies.`,
      `We are not responsible for the availability, accuracy, or content of third-party services. Third-party service outages may temporarily affect Service functionality.`,
    ],
  },
  {
    title: "12. Disclaimer of Warranties",
    content: [
      `THE SERVICE IS PROVIDED "AS IS" AND "AS AVAILABLE" WITHOUT WARRANTIES OF ANY KIND, EITHER EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO IMPLIED WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE, AND NON-INFRINGEMENT.`,
      `We do not warrant that the Service will be uninterrupted, error-free, secure, or free of viruses or other harmful components. We do not warrant that AI-generated content will meet your requirements or expectations.`,
    ],
  },
  {
    title: "13. Limitation of Liability",
    content: [
      `TO THE MAXIMUM EXTENT PERMITTED BY LAW, ${siteConfig.name.toUpperCase()} SHALL NOT BE LIABLE FOR ANY INDIRECT, INCIDENTAL, SPECIAL, CONSEQUENTIAL, OR PUNITIVE DAMAGES, INCLUDING BUT NOT LIMITED TO LOSS OF PROFITS, DATA, USE, OR GOODWILL, ARISING FROM YOUR USE OF THE SERVICE.`,
      `Our total liability for any claims arising from or related to these Terms or the Service shall not exceed the amount you paid us in the twelve (12) months preceding the claim, or $100 USD, whichever is greater.`,
    ],
  },
  {
    title: "14. Indemnification",
    content: [
      `You agree to indemnify, defend, and hold harmless ${siteConfig.name}, its officers, directors, employees, and agents from any claims, damages, losses, liabilities, and expenses (including reasonable attorneys' fees) arising from: (a) your use of the Service; (b) your User Content; (c) your violation of these Terms; (d) your violation of any third-party rights.`,
    ],
  },
  {
    title: "15. Modifications to Terms",
    content: [
      `We reserve the right to modify these Terms at any time. We will notify users of material changes by posting the updated Terms on the Service and updating the "Effective Date."`,
      `Your continued use of the Service after changes become effective constitutes acceptance of the revised Terms. If you do not agree to the new Terms, you must stop using the Service.`,
    ],
  },
  {
    title: "16. Termination",
    content: [
      `We may terminate or suspend your access to the Service immediately, without prior notice, for any reason, including breach of these Terms.`,
      `Upon termination, your right to use the Service ceases immediately. Provisions of these Terms that by their nature should survive termination shall survive, including ownership, warranty disclaimers, indemnification, and limitations of liability.`,
    ],
  },
  {
    title: "17. Governing Law & Disputes",
    content: [
      `These Terms shall be governed by and construed in accordance with the laws of India, without regard to its conflict of law provisions.`,
      `Any disputes arising from these Terms or the Service shall be resolved through good-faith negotiation. If negotiation fails, disputes shall be submitted to the exclusive jurisdiction of the courts in Bangalore, India.`,
    ],
  },
  {
    title: "18. Contact",
    content: [
      `If you have questions about these Terms, please contact us at ${supportEmail}.`,
    ],
  },
];

export default function TermsPage() {
  return (
    <section className="relative isolate overflow-hidden">
      {/* Ambient background */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <div className="absolute -top-44 left-[12%] h-72 w-72 rounded-full bg-primary/10 blur-3xl" />
        <div className="absolute right-[-12rem] top-28 h-[30rem] w-[30rem] rounded-full bg-foreground/[0.04] blur-3xl" />
      </div>

      <div className="mx-auto w-full max-w-4xl px-4 pb-16 pt-8 sm:px-6 lg:px-8 lg:pb-24 lg:pt-14">
        {/* Header */}
        <header className="mb-12">
          <p className="text-xs font-semibold uppercase tracking-[0.28em] text-muted-foreground">
            Legal
          </p>
          <h1 className="mt-4 text-4xl font-semibold tracking-tight text-foreground sm:text-5xl">
            Terms of Service
          </h1>
          <p className="mt-4 text-sm text-muted-foreground">
            Effective Date: {effectiveDate}
          </p>
          <p className="mt-5 max-w-2xl text-base leading-7 text-muted-foreground">
            Please read these Terms of Service carefully before using {siteConfig.name}. 
            By using our Service, you agree to be bound by these terms.
          </p>
        </header>

        {/* Terms sections */}
        <div className="space-y-8">
          {termsSections.map((section) => (
            <article
              key={section.title}
              className="rounded-2xl border border-border/80 bg-card/70 p-6 shadow-sm"
            >
              <h2 className="text-lg font-semibold text-foreground">
                {section.title}
              </h2>
              <div className="mt-4 space-y-3">
                {section.content.map((paragraph, idx) => (
                  <p
                    key={idx}
                    className="text-sm leading-6 text-muted-foreground"
                  >
                    {paragraph}
                  </p>
                ))}
              </div>
            </article>
          ))}
        </div>

        {/* Footer links */}
        <div className="mt-12 rounded-2xl border border-border/80 bg-background/80 p-6 sm:flex sm:items-center sm:justify-between sm:gap-6">
          <div>
            <p className="text-sm font-semibold text-foreground">
              Have questions about our terms?
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
              We&apos;re happy to clarify anything. Reach out to our support team.
            </p>
          </div>
          <div className="mt-4 flex flex-wrap gap-3 sm:mt-0">
            <Link
              href={`mailto:${supportEmail}`}
              className="inline-flex h-10 items-center justify-center rounded-full border border-border px-5 text-sm font-semibold text-foreground transition hover:border-primary/50 hover:text-primary active:scale-[0.98]"
            >
              Contact support
            </Link>
            <Link
              href="/privacy"
              className="inline-flex h-10 items-center justify-center rounded-full bg-foreground px-5 text-sm font-semibold text-background transition hover:opacity-90 active:scale-[0.98]"
            >
              Privacy Policy
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
