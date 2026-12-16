// The signed-out screens (login, invite sign-up, password reset): a centred
// scoreboard card on desktop, full-bleed on phones.
import styled from "styled-components";

import { useT } from "../i18n";
import { Card } from "./ui";

export const AuthScreen = styled.div`
  min-height: 100%;
  display: grid;
  place-items: center;
  padding: ${({ theme }) => theme.space.xl};

  @media (max-width: ${({ theme }) => theme.bp.sm}) {
    place-items: start stretch;
    padding: ${({ theme }) => `${theme.space.xxxl} ${theme.space.xl} ${theme.space.xl}`};
  }
`;

export const AuthBox = styled(Card)`
  width: 100%;
  max-width: 26rem;
  padding: ${({ theme }) => theme.space.xxl};

  @media (max-width: ${({ theme }) => theme.bp.sm}) {
    max-width: none;
    padding: 0;
    border: 0;
    background: transparent;
  }
`;

export const AuthHeading = styled.h1`
  font-size: ${({ theme }) => theme.fontSize.xl};
  font-weight: ${({ theme }) => theme.fontWeight.black};
  text-transform: uppercase;
  letter-spacing: -0.02em;
  margin-bottom: ${({ theme }) => theme.space.sm};
`;

export const AuthSub = styled.p`
  color: ${({ theme }) => theme.color.textMuted};
  font-size: ${({ theme }) => theme.fontSize.sm};
  margin-bottom: ${({ theme }) => theme.space.xl};
  overflow-wrap: anywhere;
`;

export const AuthForm = styled.form`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.space.lg};
`;

export const AuthFootnote = styled.p`
  margin-top: ${({ theme }) => theme.space.xl};
  text-align: center;
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.fontSize.xs};
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: ${({ theme }) => theme.color.textMuted};
`;

const Kicker = styled.div`
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.fontSize.xs};
  font-weight: ${({ theme }) => theme.fontWeight.bold};
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: ${({ theme }) => theme.color.primary};
`;

const Headline = styled.h1`
  margin-top: ${({ theme }) => theme.space.lg};
  font-size: clamp(2.5rem, 11vw, 3.25rem);
  font-weight: ${({ theme }) => theme.fontWeight.black};
  line-height: 0.95;
  letter-spacing: -0.045em;
  text-transform: uppercase;

  em {
    font-style: normal;
    color: ${({ theme }) => theme.color.primary};
  }
`;

const Squares = styled.div`
  display: grid;
  grid-template-columns: repeat(16, minmax(0, 1fr));
  gap: 3px;
  margin: ${({ theme }) => `${theme.space.xl} 0 ${theme.space.xl}`};

  i {
    display: block;
    height: 0.75rem;
    border-radius: 2px;
    background: ${({ theme }) => theme.color.dayFuture};
  }
  i.d {
    background: ${({ theme }) => theme.color.dayDone};
  }
  i.t {
    background: ${({ theme }) => theme.color.successFill};
  }
`;

/** Brand kicker + day-squares decoration; with `headline`, the big login
 *  question ("How much can I spend?"). */
export function AuthMasthead({ headline = false }: { headline?: boolean }) {
  const t = useT();
  return (
    <>
      <Kicker>{t("common.appName")}</Kicker>
      {headline && (
        <Headline>
          {t("auth.headlineStart")} <em>{t("auth.headlineEnd")}</em>
        </Headline>
      )}
      <Squares aria-hidden>
        {Array.from({ length: 16 }, (_, i) => (
          <i key={i} className={i < 10 ? "d" : i === 10 ? "t" : undefined} />
        ))}
      </Squares>
    </>
  );
}
