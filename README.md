# Autonomous World — MVP (Web / Phaser 3 + TypeScript)

Este projeto é um **MVP jogável** do conceito *Autonomous World* (2D isométrico top-down):
- Mundo procedural por **seed**
- Vegetação / minérios como nós coletáveis
- Animais vagando
- 1 civilização inicial (humanos/elfos/orcs) com:
  - estoque (stockpile)
  - coleta de madeira/pedra
  - construção de huts
  - reprodução simples (M + F -> 1 a 4 filhos com cooldown)
- Jogador/observador com movimento e mira com mouse
- UI mínima (HUD, seleção e painel)

## Requisitos
- Node.js 18+ (recomendado 20+)

## Rodar
```bash
npm install
npm run dev
```

Abra o endereço mostrado no terminal.

## Build
```bash
npm run build
npm run preview
```

## Observações
- Sprites são placeholders (desenhados via `Phaser.Graphics`).
- Pathfinding é A* simples em grid (bom o suficiente para o MVP).
- O foco aqui é **primeira versão jogável** e extensível.

Boa diversão!
