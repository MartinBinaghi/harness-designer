import { createContext, useContext } from "react";

const Numbers = createContext<Map<number, number> | undefined>(undefined);

/**
 * El número de cada breakout en el arnés como se arma (logic/breakouts.ts), para
 * toda la pantalla: el de las hojas impresas, también con algo oculto.
 */
export const BreakoutNumbers = Numbers.Provider;

/** Para `nodeName` y las demás de logic/nodeLabels.ts. */
export const useBreakoutNumbers = () => useContext(Numbers);
