import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export function StatCard({ label, value, delta, icon, className }: { label: string; value: React.ReactNode; delta?: string; icon?: React.ReactNode; className?: string }) {
  return (
    <Card className={cn("p-5 sm:p-6", className)}>
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm font-medium text-muted">{label}</p>
        {icon && <span className="flex size-9 items-center justify-center rounded-full bg-primary-soft text-primary [&_svg]:size-4">{icon}</span>}
      </div>
      <p className="nums display mt-3 text-[2.25rem] font-bold leading-none sm:text-5xl">{value}</p>
      {delta && <p className="mt-2 text-xs font-medium text-success">{delta}</p>}
    </Card>
  );
}

export function ProgressCard({ label, done, total, className }: { label: string; done: number; total: number; className?: string }) {
  const pct = total === 0 ? 0 : Math.round((done / total) * 100);
  return (
    <Card className={cn("p-5", className)}>
      <div className="flex items-baseline justify-between">
        <p className="text-sm font-medium text-muted">{label}</p>
        <p className="nums text-sm font-semibold">{done} / {total}</p>
      </div>
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-border" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
        <div className="h-full rounded-full bg-primary transition-[width] duration-500" style={{ width: `${pct}%` }} />
      </div>
    </Card>
  );
}
