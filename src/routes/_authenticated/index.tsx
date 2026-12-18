import { createFileRoute } from "@tanstack/react-router";
import { FraseDoDia } from "@/components/frase-do-dia";
import { AprendizadoDoDia } from "@/components/aprendizado-do-dia";
import { LinhaDoTempoCard } from "@/components/linha-do-tempo-card";
import { GoogleHealthCard } from "@/components/google-health-card";
import { MeuDiaCard } from "@/components/home/meu-dia-card";
import { ChamaHojeCard } from "@/components/home/chama-card";
import {
  AgendaHojeCard,
  QuadrosResumo,
  UrgentesCard,
  VocabularioAtalho,
} from "@/components/home/resumo-cards";

export const Route = createFileRoute("/_authenticated/")({
  component: Home,
});

const DIAS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
const MESES = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
];

function saudacao(h: number): string {
  if (h < 12) return "Bom dia";
  if (h < 18) return "Boa tarde";
  return "Boa noite";
}

/**
 * Home = painel do dia: Meu dia (rotina) no topo, depois saúde, agenda,
 * urgentes e um resumo de cada módulo — cada quadro já mostra a informação,
 * sem precisar abrir a tela.
 */
function Home() {
  const agora = new Date();
  return (
    <div className="mx-auto max-w-2xl px-4 py-5">
      <header className="mb-4 px-1">
        <p className="text-[13px] font-medium text-muted-foreground">
          {DIAS[agora.getDay()]}, {agora.getDate()} de {MESES[agora.getMonth()]}
        </p>
        <h1 className="text-[28px] font-bold leading-tight tracking-tight text-foreground">
          {saudacao(agora.getHours())}
        </h1>
      </header>

      <MeuDiaCard />
      <ChamaHojeCard />
      <GoogleHealthCard />
      <AgendaHojeCard />
      <UrgentesCard />
      <QuadrosResumo />
      <VocabularioAtalho />

      <FraseDoDia />
      <AprendizadoDoDia />
      <LinhaDoTempoCard />
    </div>
  );
}
