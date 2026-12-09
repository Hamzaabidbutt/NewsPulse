import Link from "next/link";
import { redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { Newspaper, LayoutDashboard, TrendingUp, FileText, Settings, BarChart3, Search, Globe } from "lucide-react";
import { authOptions, type SessionUser } from "@/lib/auth";
import { Badge } from "@/components/ui/badge";
import { SignOutButton } from "./_components/sign-out-button";

export const dynamic = "force-dynamic";

const NAV = [
  { href: "/admin", label: "Overview", icon: LayoutDashboard },
  { href: "/admin/topics", label: "Topics", icon: TrendingUp },
  { href: "/admin/articles", label: "Articles", icon: FileText },
  { href: "/admin/analytics", label: "Analytics", icon: BarChart3 },
  { href: "/admin/google", label: "Google / GSC", icon: Search },
  { href: "/admin/indexing", label: "Indexing", icon: Globe },
  { href: "/admin/settings", label: "Settings", icon: Settings },
];

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const session = await getServerSession(authOptions);
  const user = session?.user as unknown as SessionUser | undefined;
  if (!user?.id) redirect("/login");

  return (
    <div className="flex min-h-screen bg-background">
      <aside className="hidden w-60 shrink-0 flex-col border-r bg-muted/40 p-4 md:flex">
        <Link href="/admin" className="mb-6 flex items-center gap-2 px-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-md bg-primary text-primary-foreground">
            <Newspaper className="h-4 w-4" />
          </span>
          <span className="text-lg font-bold">NewsPulse</span>
          <Badge variant="secondary" className="ml-1">Admin</Badge>
        </Link>
        <nav className="flex flex-col gap-1">
          {NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="flex items-center gap-2 rounded-md px-3 py-2 text-sm font-medium hover:bg-accent hover:text-accent-foreground"
            >
              <item.icon className="h-4 w-4" /> {item.label}
            </Link>
          ))}
        </nav>
        <div className="mt-auto space-y-2 border-t pt-4">
          <Link href="/" target="_blank" className="block px-3 text-sm text-muted-foreground hover:text-foreground">
            View public site ↗
          </Link>
          <p className="px-3 text-xs text-muted-foreground">
            Signed in as <span className="font-medium text-foreground">{user.name}</span> ({user.role})
          </p>
          <SignOutButton />
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between border-b px-4 py-3 md:hidden">
          <Link href="/admin" className="flex items-center gap-2 font-bold">
            <Newspaper className="h-5 w-5" /> NewsPulse Admin
          </Link>
          <SignOutButton />
        </header>
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6">{children}</main>
      </div>
    </div>
  );
}
