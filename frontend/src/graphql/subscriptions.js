export const onResponseStream = /* GraphQL */ `
  subscription OnResponseStream($sessionId: String!) {
    onResponseStream(sessionId: $sessionId) {
      sessionId
      chunk
      isFinal
    }
  }
`;
