import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { corDe } from "@/features/rotina/types";
import { usePratos } from "../hooks";

/** Campo opcional "Prato" — usado na Rotina, Agenda, Kanban e Prioridades. */
export function SeletorPrato({
  valor,
  onChange,
  dica,
  className,
}: {
  valor: string | null;
  onChange: (id: string | null) => void;
  dica?: string;
  className?: string;
}) {
  const { data: pratos = [] } = usePratos();
  if (pratos.length === 0) return null;
  return (
    <div className={cn("space-y-1.5", className)}>
      <Label>Prato (opcional)</Label>
      <Select value={valor ?? "none"} onValueChange={(v) => onChange(v === "none" ? null : v)}>
        <SelectTrigger>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="none">Sem prato</SelectItem>
          {pratos.map((p) => (
            <SelectItem key={p.id} value={p.id}>
              <span className="flex items-center gap-2">
                <span className={cn("size-2.5 rounded-full", corDe(p.cor).chip)} />
                {p.nome}
              </span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {dica && <p className="text-xs text-muted-foreground">{dica}</p>}
    </div>
  );
}
