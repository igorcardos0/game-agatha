import fundo from '../assets/cenario/fundo_ceu_nuvens.png';

/** Tela provisória da Etapa 0: fundo do céu + título. A mesa entra na Etapa 3. */
export function App() {
  return (
    <main
      className="relative flex h-full flex-col items-center justify-center bg-cover bg-center"
      style={{ backgroundImage: `url(${fundo})` }}
    >
      <h1 className="font-display text-5xl font-extrabold text-ink-strong drop-shadow-sm">
        Paciência nas Nuvens
      </h1>
      <p className="mt-2 font-sans text-lg text-ink">Em construção ☁️</p>
    </main>
  );
}
