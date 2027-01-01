import { Link, useRouterState } from "@tanstack/react-router";
import {
  FileText,
  Truck,
  Receipt,
  LayoutDashboard,
  FolderOpen,
  BookOpenText,
  Users,
  Settings,
  ShieldCheck,
  ScanText,
} from "lucide-react";
import { useAccount } from "./AccountControls";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";
import logo from "@/assets/ain-logo.png.asset.json";

const main = [
  { title: "Dashboard", to: "/", icon: LayoutDashboard, exact: true },
  { title: "Profit & Loss", to: "/profitloss", icon: Receipt },
  { title: "Financial Records", to: "/financial-records", icon: BookOpenText },
  { title: "Customers", to: "/customers", icon: Users },
] as const;

const create = [
  { title: "Create Quotation", type: "quotation", icon: FileText },
  { title: "Create Delivery Note", type: "delivery-note", icon: Truck },
  { title: "Create Tax Invoice", type: "tax-invoice", icon: Receipt },
  { title: "Create Statement of Account", type: "statement-of-account", icon: FileText },
] as const;

export function AppSidebar() {
  const { state, setOpenMobile } = useSidebar();
  const collapsed = state === "collapsed";
  const path = useRouterState({ select: (r) => r.location.pathname });
  const close = () => setOpenMobile(false);
  const { access, user } = useAccount();

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="border-b border-sidebar-border">
        <Link to="/" onClick={close} className="flex items-center justify-center px-1 py-1.5">
          <img
            src={logo.url}
            alt="AIN General Trading LLC"
            className={collapsed ? "h-8 w-8 object-contain" : "h-auto w-44 object-contain"}
          />
        </Link>
      </SidebarHeader>
      <SidebarContent className="sidebar-scrollbar">
        <SidebarGroup>
          <SidebarGroupLabel>Manage</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {main.map((item) => {
                const active = "exact" in item ? path === item.to : path.startsWith(item.to);
                return (
                  <SidebarMenuItem key={item.to}>
                    <SidebarMenuButton asChild isActive={active} tooltip={item.title}>
                      <Link to={item.to} onClick={close}>
                        <item.icon className="h-4 w-4" />
                        <span>{item.title}</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}
              {access?.isOwner && (
                <SidebarMenuItem>
                  <SidebarMenuButton
                    asChild
                    isActive={path === "/ain-control-access"}
                    tooltip="Owner panel"
                  >
                    <Link to="/ain-control-access" onClick={close}>
                      <ShieldCheck className="h-4 w-4" />
                      <span>Owner panel</span>
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              )}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
        <SidebarGroup>
          <SidebarGroupLabel>Documents</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton
                  asChild
                  isActive={path.startsWith("/documents")}
                  tooltip="All Documents"
                >
                  <Link to="/documents" onClick={close}>
                    <FolderOpen className="h-4 w-4" />
                    <span>All Documents</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
        <SidebarGroup>
          <SidebarGroupLabel>Tools</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton
                  asChild
                  isActive={path === "/pdf-extractor"}
                  tooltip="PDF to JSON Extractor"
                >
                  <Link to="/pdf-extractor" onClick={close}>
                    <ScanText className="h-4 w-4" />
                    <span>PDF to JSON Extractor</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
        <SidebarGroup>
          <SidebarGroupLabel>Create</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {create.map((item) => {
                const active = path === `/create/${item.type}`;
                return (
                  <SidebarMenuItem key={item.type}>
                    <SidebarMenuButton asChild isActive={active} tooltip={item.title}>
                      <Link
                        to="/create/$type"
                        params={{ type: item.type }}
                        search={{ from: undefined }}
                        onClick={close}
                      >
                        <item.icon className="h-4 w-4" />
                        <span>{item.title}</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter className="border-t border-sidebar-border">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              asChild
              isActive={path.startsWith("/settings")}
              tooltip="Company Settings"
            >
              <Link to="/settings" onClick={close}>
                <Settings className="h-4 w-4" />
                <span>Company Settings</span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
        {!collapsed && user?.email && (
          <p className="break-all px-2 py-1 text-[11px] leading-snug text-sidebar-foreground/60">
            {user.email}
          </p>
        )}
      </SidebarFooter>
    </Sidebar>
  );
}
