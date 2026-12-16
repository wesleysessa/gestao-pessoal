import type { NovoPrato } from "./types";

/** Pratos iniciais — criados pelo app no primeiro acesso. Tudo editável depois. */
export const MODELO_PRATOS: Omit<NovoPrato, "ordem">[] = [
  { nome: "Saúde", tipo: "vidro", cor: "verde" },
  { nome: "Espiritualidade", tipo: "vidro", cor: "teal" },
  { nome: "Família", tipo: "vidro", cor: "rosa" },
  { nome: "Conhecimento", tipo: "plastico", cor: "azul" },
  { nome: "Trabalho", tipo: "plastico", cor: "cinza" },
  { nome: "Finanças", tipo: "plastico", cor: "amarelo" },
  { nome: "Amizades", tipo: "plastico", cor: "laranja" },
];

/**
 * Itens do modelo da Rotina do Dia (por título) → prato. Só etiqueta itens
 * que ainda não têm prato.
 */
export const ROTINA_PARA_PRATO: Record<string, string> = {
  "Acordar e atividade física": "Saúde",
  "Deitar até 22h": "Saúde",
  "Leitura até 21h30": "Espiritualidade",
  "Reflexão do dia · empresa → casa": "Espiritualidade",
  "Café com notícias": "Conhecimento",
  "Inglês até 7h30": "Conhecimento",
  "Treino no carro ~10 min": "Conhecimento",
  "Voltando pro almoço": "Conhecimento",
};

/** Família: um item diário na Rotina e dois eventos semanais na Agenda. */
export const FAMILIA_ROTINA = {
  horario: "19:30",
  titulo: "Jantar sem celular",
  categoria: "Família · presença",
  cor: "rosa",
  descricao: "Presença de verdade: celular longe na hora do jantar.",
  palavras_chave: ["jantar sem celular", "jantei sem celular"],
};

export const FAMILIA_EVENTOS = [
  { titulo: "Momento a dois", diaDaSemana: 6 }, // sábado
  { titulo: "Programa com os filhos", diaDaSemana: 0 }, // domingo
];
