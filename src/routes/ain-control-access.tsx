import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AccountForm, useAccount } from "@/components/app/AccountControls";
import { AccessStatusCard, AuthShell, Splash } from "@/components/app/AccessGate";
import { useMinimumSplash } from "@/hooks/use-minimum-splash";
import { PageHeader } from "@/components/app/PageHeader";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ownerListMembers, ownerSetMemberStatus, type MemberStatus } from "@/lib/workspace-access";
import { formatDate } from "@/lib/calc";

export const Route = createFileRoute("/ain-control-access")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Account access — AIN Documents Studio" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: OwnerAccessPage,
});

function OwnerAccessPage() {
  const { user, access, accessLoading, accessError } = useAccount();
  const showSplash = useMinimumSplash(accessLoading);
  if (showSplash) return <Splash />;
  if (!user) {
    return (
      <AuthShell>
        <h1 className="mb-4 text-xl font-semibold">Owner sign in</h1>
        <AccountForm returnPath="/ain-control-access" />
      </AuthShell>
    );
  }
  if (accessError)
    return (
      <p role="alert" className="p-6 text-sm text-destructive">
        {accessError.message}
      </p>
    );
  if (!access?.isOwner) {
    return access?.status === "approved" ? (
      <div className="mx-auto max-w-md space-y-3 px-4 py-12 text-center">
        <h1 className="text-xl font-semibold">No access</h1>
        <p className="text-sm text-muted-foreground">This account cannot open this page.</p>
        <Button asChild variant="outline">
          <Link to="/">Go to dashboard</Link>
        </Button>
      </div>
    ) : (
      <AuthShell>
        <AccessStatusCard />
      </AuthShell>
    );
  }
  return <OwnerPanel />;
}

const STATUS_STYLE: Record<MemberStatus, string> = {
  pending: "bg-brand/25 text-brand-foreground",
  approved: "bg-success/15 text-success",
  rejected: "bg-destructive/10 text-destructive",
  revoked: "bg-muted text-muted-foreground",
};

function OwnerPanel() {
  const queryClient = useQueryClient();
  const members = useQuery({
    queryKey: ["workspace-members"],
    queryFn: ownerListMembers,
  });
  const update = useMutation({
    mutationFn: ({ id, status }: { id: string; status: Exclude<MemberStatus, "pending"> }) =>
      ownerSetMemberStatus(id, status),
    onSuccess: (_data, variables) => {
      toast.success(
        variables.status === "approved"
          ? "Member approved."
          : variables.status === "rejected"
            ? "Request rejected."
            : "Access revoked.",
      );
      void queryClient.invalidateQueries({ queryKey: ["workspace-members"] });
    },
    onError: (error) =>
      toast.error(error instanceof Error ? error.message : "Could not update member."),
  });
  const rows = members.data ?? [];
  return (
    <div className="mx-auto max-w-7xl space-y-6 px-3 py-6 sm:px-6">
      <PageHeader
        eyebrow="Owner"
        title="Owner control panel"
        description="Approve team members and oversee shared company documents."
      />
      {members.isError ? (
        <p role="alert" className="text-sm text-destructive">
          {members.error.message}
        </p>
      ) : members.isLoading ? (
        <p className="py-6 text-sm text-muted-foreground">Loading members…</p>
      ) : (
        <div className="overflow-hidden rounded-xl border bg-card shadow-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Email</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Requested</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((member) => (
                <TableRow key={member.user_id}>
                  <TableCell>{member.email || "—"}</TableCell>
                  <TableCell>
                    {member.is_owner ? (
                      <Badge>Owner</Badge>
                    ) : (
                      <span
                        className={`rounded-full px-2 py-0.5 text-xs capitalize ${STATUS_STYLE[member.status]}`}
                      >
                        {member.status}
                      </span>
                    )}
                  </TableCell>
                  <TableCell>{formatDate(member.requested_at.slice(0, 10))}</TableCell>
                  <TableCell className="text-right">
                    {!member.is_owner && (
                      <div className="flex justify-end gap-2">
                        {member.status !== "approved" && (
                          <Button
                            size="sm"
                            disabled={update.isPending}
                            onClick={() =>
                              update.mutate({ id: member.user_id, status: "approved" })
                            }
                          >
                            {member.status === "pending" ? "Approve" : "Restore"}
                          </Button>
                        )}
                        {member.status === "pending" && (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={update.isPending}
                            onClick={() =>
                              update.mutate({ id: member.user_id, status: "rejected" })
                            }
                          >
                            Reject
                          </Button>
                        )}
                        {member.status === "approved" && (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={update.isPending}
                            onClick={() => update.mutate({ id: member.user_id, status: "revoked" })}
                          >
                            Revoke
                          </Button>
                        )}
                      </div>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
