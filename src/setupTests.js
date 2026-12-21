// v1.97 (C2): teto por teste folgado para máquina disputada/CI lento.
// O padrão do Jest (5s) transformava lentidão em falha intermitente
// (ex.: espera real de revoke de 4s + montagem sob cobertura). A espera
// continua por condição (src/espera-teste.js); isto só evita que o
// relógio do Jest corte um teste que estava progredindo.
jest.setTimeout(30000);
