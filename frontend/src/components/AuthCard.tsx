// The centred single-card layout of the signed-out screens (invite sign-up,
// password reset). Same look as the login screen.
import styled from "styled-components";

import { Card } from "./ui";

export const AuthScreen = styled.div`
  min-height: 100%;
  display: grid;
  place-items: center;
  padding: ${({ theme }) => theme.space.xl};

  @media (max-width: ${({ theme }) => theme.bp.sm}) {
    padding: ${({ theme }) => theme.space.lg};
  }
`;

export const AuthBox = styled(Card)`
  width: 100%;
  max-width: 22.5rem;
`;

export const AuthHeading = styled.h1`
  font-size: ${({ theme }) => theme.fontSize.lg};
  margin-bottom: ${({ theme }) => theme.space.xs};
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
