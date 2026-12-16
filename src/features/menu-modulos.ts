import {
  IconRepeat,
  IconChartDonut,
  IconSettings,
  IconLanguage,
  IconNotebook,
  IconBooks,
  IconBulb,
  IconCalendar,
  IconDroplet,
  IconFlag,
  IconLayoutKanban,
  IconTimeline,
} from "@tabler/icons-react";
import type { AppIcon } from "@/components/app-icon";

export type ModuloMenu = {
  label: string;
  to: string;
  icon: AppIcon;
};

/**
 * Registro central do menu. Cada novo módulo (nova área do app) ganha uma
 * entrada aqui — é a fonte usada pelo drawer (AppShell) e pela home.
 */
export const MENU_MODULOS: ModuloMenu[] = [
  { label: "Rotina do Dia", to: "/rotinas", icon: IconRepeat },
  { label: "Pratos da Vida", to: "/pratos", icon: IconChartDonut },
  { label: "Agenda", to: "/agenda", icon: IconCalendar },
  { label: "Lista de Prioridades", to: "/prioridades", icon: IconFlag },
  { label: "Kanban", to: "/kanban", icon: IconLayoutKanban },
  { label: "Vocabulário", to: "/vocabulario", icon: IconLanguage },
  { label: "Diário", to: "/diario", icon: IconNotebook },
  { label: "Livros", to: "/livros", icon: IconBooks },
  { label: "Linha do Tempo", to: "/linha-do-tempo", icon: IconTimeline },
  { label: "Hidratação", to: "/agua", icon: IconDroplet },
  { label: "Melhorias", to: "/melhorias", icon: IconBulb },
  { label: "Cadastros", to: "/cadastros", icon: IconSettings },
];
