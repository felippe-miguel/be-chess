/** Os numeros dos dois lado a lado: um em verde, o outro em violeta. */
import type { ReactNode } from 'react';

import crownIcon from '../../assets/study/crown.png';
import hourglassIcon from '../../assets/study/endgames.png';
import starIcon from '../../assets/classification/best.png';
import openBookIcon from '../../assets/classification/book.png';
import booksArt from '../../assets/compare/books.webp';
import phaseEndgame from '../../assets/compare/phase-endgame.webp';
import phaseMiddlegame from '../../assets/compare/phase-middlegame.webp';
import phaseOpening from '../../assets/compare/phase-opening.webp';
import drawIcon from '../../assets/games/draw.png';
import lossIcon from '../../assets/games/loss.png';
import nativeIcon from '../../assets/games/native.png';
import winIcon from '../../assets/games/win.png';
import medalLocked from '../../assets/home/medal-locked.png';
import puzzleIcon from '../../assets/home/puzzle.png';
import bookIcon from '../../assets/nav/book.png';
import bishopIcon from '../../assets/pieces/wB.png';
import kingIcon from '../../assets/pieces/wK.png';
import knightIcon from '../../assets/pieces/wN.png';
import pawnIcon from '../../assets/pieces/wP.png';
import rookIcon from '../../assets/pieces/wR.png';
import boltIcon from '../../assets/stats/bolt.png';
import targetIcon from '../../assets/stats/target.png';
import trophyIcon from '../../assets/stats/trophy.png';
import bulbIcon from '../../assets/study/bulb.png';
import matesIcon from '../../assets/study/mates.png';
import type { Phase } from '../review/analysisSummary.js';
import { ClassificationIcon } from '../review/ClassificationIcon.js';
import type { MistakeKind } from '../review/mistakeKinds.js';
import { Panel } from '../ui/Panel.js';
import type { ComparedBar, ComparedBars, Comparison, Pair } from './comparison.js';

const MISTAKE_ICONS: Readonly<Record<MistakeKind, string>> = {
  'hanging-piece': rookIcon,
  fork: knightIcon,
  pin: bishopIcon,
  skewer: boltIcon,
  'discovered-attack': bulbIcon,
  'trapped-piece': medalLocked,
  promotion: crownIcon,
  'lost-material': pawnIcon,
  'allowed-mate': kingIcon,
  'missed-mate': matesIcon,
  'missed-win': trophyIcon,
  stalemate: drawIcon,
  positional: targetIcon,
  other: puzzleIcon,
};

const PHASE_ART: Readonly<Record<Phase, string>> = {
  opening: phaseOpening,
  middlegame: phaseMiddlegame,
  endgame: phaseEndgame,
};

const oneDecimal = new Intl.NumberFormat('pt-BR', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

const decimal = (value: number | null) =>
  value === null ? '—' : oneDecimal.format(value);
const percent = (value: number | null) =>
  value === null ? '—' : `${String(Math.round(value))}%`;

type Names = readonly [string, string];

/** Os dois valores, cada um na cor do jogador. */
function Values({ a, b }: Pair<ReactNode>) {
  return (
    <span className="compare-values">
      <span className="side-a">{a}</span>
      <span className="side-b">{b}</span>
    </span>
  );
}

function Legend({ names }: { names: Names }) {
  return (
    <ul className="compare-legend">
      <li className="legend-a">{names[0]}</li>
      <li className="legend-b">{names[1]}</li>
    </ul>
  );
}

interface BarsProps<Key extends string> {
  bars: ComparedBars<Key>;
  names: Names;
  /** O que o botao de recolher mostra. */
  more: string;
  icon(key: Key): ReactNode;
}

function Bars<Key extends string>({ bars, names, more, icon }: BarsProps<Key>) {
  const width = (value: number | null) =>
    `${String(bars.max === 0 ? 0 : (100 * (value ?? 0)) / bars.max)}%`;
  const list = (rows: readonly ComparedBar<Key>[]) => (
    <ul className="compare-bars">
      {rows.map(({ key, label, a, b }) => (
        <li key={key} title={`${names[0]}: ${decimal(a)} · ${names[1]}: ${decimal(b)}`}>
          <span className="compare-icon">{icon(key)}</span>
          <span>{label}</span>
          <span className="compare-tracks" aria-hidden="true">
            <span className="fill-a" style={{ width: width(a) }} />
            <span className="fill-b" style={{ width: width(b) }} />
          </span>
          <Values a={decimal(a)} b={decimal(b)} />
        </li>
      ))}
    </ul>
  );

  return (
    <>
      {list(bars.main)}
      {bars.rest.length === 0 ? null : (
        <details className="compare-more">
          <summary>{more}</summary>
          {list(bars.rest)}
        </details>
      )}
      <Legend names={names} />
    </>
  );
}

/** Um anel por jogador, o de fora do primeiro. */
function ScoreRing({ score }: { score: Pair }) {
  const ring = (side: 'a' | 'b', radius: number) => (
    <>
      <circle className="ring-track" cx="60" cy="60" r={radius} />
      <circle
        className={`ring-${side}`}
        cx="60"
        cy="60"
        r={radius}
        pathLength={100}
        strokeDasharray={`${String(score[side] ?? 0)} 100`}
        transform="rotate(-90 60 60)"
      />
    </>
  );
  return (
    <div className="compare-ring">
      <svg viewBox="0 0 120 120" aria-hidden="true">
        {ring('a', 55)}
        {ring('b', 46)}
      </svg>
      <div>
        <img src={trophyIcon} alt="" />
        <span>Aproveitamento</span>
        <Values a={percent(score.a)} b={percent(score.b)} />
      </div>
    </div>
  );
}

interface CompareStatsProps {
  comparison: Comparison;
  names: Names;
}

export function CompareStats({ comparison, names }: CompareStatsProps) {
  const { games, outcomes, moves, mistakes, phases, openings } = comparison;

  const tiles = [
    { icon: nativeIcon, label: 'Partidas', a: games.a, b: games.b, shares: null },
    ...(
      [
        { key: 'wins', icon: winIcon, label: 'Vitórias' },
        { key: 'draws', icon: drawIcon, label: 'Empates' },
        { key: 'losses', icon: lossIcon, label: 'Derrotas' },
      ] as const
    ).map(({ key, icon, label }) => {
      const { a, b } = outcomes[key];
      return {
        icon,
        label,
        a: a.count,
        b: b.count,
        shares: { a: percent(a.share), b: percent(b.share) },
      };
    }),
  ];

  const averages = [
    {
      icon: targetIcon,
      label: 'Precisão',
      a: percent(comparison.accuracy.a),
      b: percent(comparison.accuracy.b),
    },
    {
      icon: pawnIcon,
      label: 'Lances por partida',
      a: decimal(comparison.length.a),
      b: decimal(comparison.length.b),
    },
    {
      icon: bookIcon,
      label: 'Aberturas diferentes',
      a: comparison.variety.a,
      b: comparison.variety.b,
    },
  ];

  return (
    <>
      <Panel
        title="Comparativo geral"
        icon="chart"
        subtitle="Principais resultados e aproveitamento."
        className="compare-overview"
      >
        <div className="compare-overview-body">
          <div>
            <ul className="compare-tiles">
              {tiles.map(({ icon, label, a, b, shares }) => (
                <li key={label}>
                  <img src={icon} alt="" />
                  <Values a={a} b={b} />
                  <span>{label}</span>
                  {shares === null ? null : (
                    <small>
                      {shares.a} · {shares.b}
                    </small>
                  )}
                </li>
              ))}
            </ul>
            <Legend names={names} />
          </div>
          <ScoreRing score={comparison.score} />
        </div>
      </Panel>

      <Panel
        title="Desempenho médio"
        icon="target"
        art={targetIcon}
        subtitle="Médias das partidas."
        className="compare-averages"
      >
        <table className="compare-table">
          <thead>
            <tr>
              <td />
              <th scope="col">{names[0]}</th>
              <th scope="col">{names[1]}</th>
            </tr>
          </thead>
          <tbody>
            {averages.map(({ icon, label, a, b }) => (
              <tr key={label}>
                <th scope="row">
                  <img src={icon} alt="" />
                  {label}
                </th>
                <td className="side-a">{a}</td>
                <td className="side-b">{b}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>

      <Panel
        title="Classificação dos lances"
        icon="list"
        art={starIcon}
        subtitle="Média de lances por partida."
        className="compare-half"
      >
        <Bars
          bars={moves}
          names={names}
          more="Ver as outras classificações"
          icon={(key) => <ClassificationIcon classification={key} />}
        />
      </Panel>

      <Panel
        title="Erros por tipo"
        icon="warning"
        subtitle="Média de ocorrências por partida."
        className="compare-half compare-mistakes"
      >
        {mistakes.main.length === 0 ? (
          <p className="panel-section-note">Nenhum erro registrado nestas partidas.</p>
        ) : (
          <Bars
            bars={mistakes}
            names={names}
            more="Ver os outros tipos"
            icon={(key) => (
              <img
                src={
                  (MISTAKE_ICONS as Readonly<Record<string, string>>)[key] ?? puzzleIcon
                }
                alt=""
              />
            )}
          />
        )}
      </Panel>

      <Panel
        title="Fases da partida"
        icon="clock"
        art={hourglassIcon}
        subtitle="Precisão por fase do jogo."
        className="compare-phases"
      >
        <ul className="phase-shields">
          {phases.map(({ key, label, a, b }) => (
            <li key={key}>
              <img src={PHASE_ART[key]} alt="" />
              <div>
                <strong>{label}</strong>
                <Values a={percent(a)} b={percent(b)} />
              </div>
            </li>
          ))}
        </ul>
        <Legend names={names} />
      </Panel>

      <Panel
        title="Aberturas mais jogadas"
        icon="book"
        art={openBookIcon}
        subtitle="Aberturas mais frequentes por jogador."
        className="compare-openings"
      >
        {openings.length === 0 ? (
          <p className="panel-section-note">Nenhuma abertura nestas partidas.</p>
        ) : (
          <div className="compare-openings-body">
            <table className="compare-table">
              <thead>
                <tr>
                  <th scope="col">#</th>
                  <th scope="col">{names[0]}</th>
                  <th scope="col">{names[1]}</th>
                </tr>
              </thead>
              <tbody>
                {openings.map(({ a, b }, index) => (
                  <tr key={index}>
                    <th scope="row">{index + 1}º</th>
                    {[a, b].map((opening, side) => (
                      <td key={side}>
                        {opening === null ? '—' : `${opening.label} (${opening.games})`}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            <img src={booksArt} alt="" />
          </div>
        )}
      </Panel>
    </>
  );
}
