/**
 * Grafico de avaliacao da partida: a area clara e a chance de vitoria das
 * brancas em cada posicao analisada, com um ponto colorido nos lances que
 * decidiram o jogo. Clicar navega ate aquele ply.
 *
 * Toda a geometria vem de `graphGeometry` (puro e testado); aqui so ha SVG.
 */
import {
  formatEvaluation,
  graphGeometry,
  graphMarkers,
  type MoveReview,
  type PositionAnalysis,
} from './reviewModel.js';

/**
 * Coordenadas internas do SVG. O `viewBox` escala para a largura real do
 * painel, entao estes numeros sao so a proporcao da curva.
 */
const WIDTH = 300;
const HEIGHT = 80;

/** Folga vertical dos pontos: sem ela, o de uma posicao de mate sairia cortado. */
const MARKER_INSET = 5;

interface EvalGraphProps {
  analyses: readonly PositionAnalysis[];
  /** Classificacao dos lances, para os pontos coloridos. */
  reviews: readonly MoveReview[];
  viewPly: number;
  goToPly: (ply: number) => void;
}

export function EvalGraph({ analyses, reviews, viewPly, goToPly }: EvalGraphProps) {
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
      <rect x="0" y="0" width={WIDTH} height={HEIGHT} className="eval-graph-black" />
      <polygon points={geometry.area} className="eval-graph-white" />
      <line
        x1="0"
        y1={geometry.zeroY}
        x2={WIDTH}
        y2={geometry.zeroY}
        className="eval-graph-zero"
      />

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
        Um traco de comprimento quase zero com ponta redonda, e nao `<circle>`:
        o `preserveAspectRatio="none"` esticaria o circulo na largura do painel,
        e `non-scaling-stroke` mantem a ponta redonda.
      */}
      {graphMarkers(geometry.points, reviews).map(({ ply, x, y, classification }) => (
        <path
          key={ply}
          d={`M${x} ${Math.min(HEIGHT - MARKER_INSET, Math.max(MARKER_INSET, y))}h0.01`}
          className={`eval-graph-marker class-badge-${classification}`}
        />
      ))}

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
