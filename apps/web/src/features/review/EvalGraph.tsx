/**
 * Grafico de avaliacao da partida: vantagem das brancas para cima, das
 * pretas para baixo, um ponto por posicao analisada. Clicar navega ate
 * aquele ply.
 *
 * Toda a geometria vem de `graphGeometry` (puro e testado); aqui so ha SVG.
 */
import { formatEvaluation, graphGeometry, type PositionAnalysis } from './reviewModel.js';

/**
 * Coordenadas internas do SVG. O `viewBox` escala para a largura real do
 * painel, entao estes numeros sao so a proporcao da curva.
 */
const WIDTH = 300;
const HEIGHT = 80;

interface EvalGraphProps {
  analyses: readonly PositionAnalysis[];
  viewPly: number;
  goToPly: (ply: number) => void;
}

export function EvalGraph({ analyses, viewPly, goToPly }: EvalGraphProps) {
  const geometry = graphGeometry(analyses, WIDTH, HEIGHT);
  if (geometry.points.length === 0) {
    return null;
  }

  const activePoint = geometry.points.find((point) => point.ply === viewPly);

  return (
    <svg
      className="eval-graph"
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      preserveAspectRatio="none"
      role="img"
      aria-label="Grafico de avaliacao da partida"
    >
      {/* Metade de cima: territorio das brancas. */}
      <rect
        x="0"
        y="0"
        width={WIDTH}
        height={geometry.zeroY}
        className="eval-graph-white"
      />
      <rect
        x="0"
        y={geometry.zeroY}
        width={WIDTH}
        height={HEIGHT - geometry.zeroY}
        className="eval-graph-black"
      />
      <line
        x1="0"
        y1={geometry.zeroY}
        x2={WIDTH}
        y2={geometry.zeroY}
        className="eval-graph-zero"
      />
      <polyline points={geometry.polyline} className="eval-graph-line" />

      {activePoint !== undefined ? (
        <line
          x1={activePoint.x}
          y1="0"
          x2={activePoint.x}
          y2={HEIGHT}
          className="eval-graph-cursor"
        />
      ) : null}

      {/*
        Area clicavel por ponto. Fica por cima da curva e e invisivel: o alvo
        de clique precisa ser maior que o ponto desenhado para ser usavel.
      */}
      {geometry.points.map((point) => (
        <rect
          key={point.ply}
          x={Math.max(0, point.x - WIDTH / (2 * geometry.points.length))}
          y="0"
          width={WIDTH / geometry.points.length}
          height={HEIGHT}
          className="eval-graph-hit"
          onClick={() => {
            goToPly(point.ply);
          }}
        >
          <title>{`Lance ${point.ply}: ${formatEvaluation(point.cp)}`}</title>
        </rect>
      ))}
    </svg>
  );
}
