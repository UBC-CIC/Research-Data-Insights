const { initializeConnection } = require("./initializeConnection");
let { SM_DB_CREDENTIALS, RDS_PROXY_ENDPOINT } = process.env;

let sqlConnection = global.sqlConnection;

exports.handler = async (event) => {
  const response = {
    statusCode: 200,
    headers: {
      "Access-Control-Allow-Headers":
        "Content-Type,X-Amz-Date,Authorization,X-Api-Key,X-Amz-Security-Token",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "*",
    },
    body: "",
  };

  if (!sqlConnection) {
    await initializeConnection(SM_DB_CREDENTIALS, RDS_PROXY_ENDPOINT);
    sqlConnection = global.sqlConnection;
  }

  try {
    const pathData = event.httpMethod + " " + event.resource;
    const cognito_id = event.requestContext?.authorizer?.userId;

    if (!cognito_id) {
      throw new Error("Missing user ID");
    }

    switch (pathData) {
      case "GET /agenda/{agenda_id}/prompts": {
        const agenda_id = event.pathParameters?.agenda_id;

        if (!agenda_id) {
          throw new Error("Missing agenda ID");
        }

        // Get user_id and roles
        const userRow = await sqlConnection`
          SELECT user_id, roles FROM users WHERE cognito_id = ${cognito_id}
        `;

        if (!userRow || userRow.length === 0) {
          throw new Error("User not found in users table");
        }

        const user_id = userRow[0].user_id;
        const userRoles = userRow[0].roles || [];

        // Check if user is owner OR collaborator
        const accessCheck = await sqlConnection`
          SELECT ra.* FROM research_agenda ra
          LEFT JOIN agenda_collaborators ac ON ra.id_research_agenda = ac.research_agenda_id
          WHERE ra.id_research_agenda = ${agenda_id} 
          AND (ra.user_id = ${user_id} OR ac.user_id = ${user_id})
          LIMIT 1
        `;

        if (!accessCheck || accessCheck.length === 0) {
          throw new Error("Agenda not found or access denied");
        }

        let prompts;

        // Check if user has researcher role
        const isResearcher = userRoles.includes("researcher");

        if (isResearcher) {
          // Researchers get all prompts for the agenda + global defaults with user information, ordered by most recent
          promptHistory = await sqlConnection`
            SELECT 
              rap.*,
              u.first_name,
              u.last_name,
              u.user_email,
              u.username
            FROM research_agenda_prompts rap
            LEFT JOIN users u ON rap.user_id = u.user_id
            WHERE rap.research_agenda_id = ${agenda_id}
            UNION ALL
            SELECT 
              rap.*,
              u.first_name,
              u.last_name,
              u.user_email,
              u.username
            FROM research_agenda_prompts rap
            LEFT JOIN users u ON rap.user_id = u.user_id
            WHERE rap.research_agenda_id IS NULL
            ORDER BY created_at DESC
          `;
          currentPrompts = await sqlConnection`
            WITH user_general_rag AS (
              SELECT * FROM research_agenda_prompts 
              WHERE research_agenda_id = ${agenda_id} 
                AND user_id = ${user_id} 
                AND prompt_type = 'general_rag'
              ORDER BY created_at DESC
              LIMIT 1
            ),
            user_scoring AS (
              SELECT * FROM research_agenda_prompts 
              WHERE research_agenda_id = ${agenda_id} 
                AND user_id = ${user_id} 
                AND prompt_type = 'scoring'
              ORDER BY created_at DESC
              LIMIT 1
            ),
            global_defaults AS (
              SELECT * FROM research_agenda_prompts 
              WHERE research_agenda_id IS NULL
            )
            SELECT * FROM user_general_rag
            UNION ALL
            SELECT * FROM user_scoring 
            UNION ALL
            SELECT * FROM global_defaults
            ORDER BY prompt_type, created_at DESC
            `;
          response.body = JSON.stringify({ promptHistory, currentPrompts });
        } else {
          // Members get exactly 4 prompts: 2 most recent user prompts + 2 current defaults
          prompts = await sqlConnection`
            WITH user_general_rag AS (
              SELECT * FROM research_agenda_prompts 
              WHERE research_agenda_id = ${agenda_id} 
                AND user_id = ${user_id} 
                AND prompt_type = 'general_rag'
              ORDER BY created_at DESC
              LIMIT 1
            ),
            user_scoring AS (
              SELECT * FROM research_agenda_prompts 
              WHERE research_agenda_id = ${agenda_id} 
                AND user_id = ${user_id} 
                AND prompt_type = 'scoring'
              ORDER BY created_at DESC
              LIMIT 1
            ),
            agenda_defaults AS (
              SELECT * FROM research_agenda_prompts 
              WHERE research_agenda_id = ${agenda_id} AND is_default = true
            ),
            global_defaults AS (
              SELECT * FROM research_agenda_prompts 
              WHERE research_agenda_id IS NULL
            ),
            current_defaults AS (
              SELECT * FROM agenda_defaults
              WHERE EXISTS (SELECT 1 FROM agenda_defaults)
              UNION ALL
              SELECT * FROM global_defaults
              WHERE NOT EXISTS (SELECT 1 FROM agenda_defaults)
            )
            SELECT * FROM user_general_rag
            UNION ALL
            SELECT * FROM user_scoring
            UNION ALL
            SELECT * FROM current_defaults
            ORDER BY prompt_type, created_at DESC
          `;
          response.body = JSON.stringify(prompts);
        }
        break;
      }

      case "POST /agenda/{agenda_id}/prompts": {
        const agenda_id = event.pathParameters?.agenda_id;
        const body = JSON.parse(event.body || "{}");
        const { prompt_type, prompt_text, is_default = false } = body;

        if (!agenda_id) {
          throw new Error("Missing agenda ID");
        }

        if (!prompt_type || !prompt_text) {
          throw new Error(
            "Missing required fields: prompt_type or prompt_text"
          );
        }

        // Get user_id
        const userRow = await sqlConnection`
          SELECT user_id FROM users WHERE cognito_id = ${cognito_id}
        `;

        if (!userRow || userRow.length === 0) {
          throw new Error("User not found in users table");
        }

        const user_id = userRow[0].user_id;

        // Check if user is owner OR collaborator
        const accessCheck = await sqlConnection`
          SELECT ra.* FROM research_agenda ra
          LEFT JOIN agenda_collaborators ac ON ra.id_research_agenda = ac.research_agenda_id
          WHERE ra.id_research_agenda = ${agenda_id} 
          AND (ra.user_id = ${user_id} OR ac.user_id = ${user_id})
          LIMIT 1
        `;

        if (!accessCheck || accessCheck.length === 0) {
          throw new Error("Agenda not found or access denied");
        }

        // If the new prompt is being set as default, first set all other prompts
        // for the same agenda, user_id, and prompt_type to is_default = false
        if (is_default) {
          await sqlConnection`
            UPDATE research_agenda_prompts 
            SET is_default = false, updated_at = now()
            WHERE research_agenda_id = ${agenda_id} 
              AND user_id = ${user_id} 
              AND prompt_type = ${prompt_type}
              AND is_default = true
          `;
        }

        const result = await sqlConnection`
          INSERT INTO research_agenda_prompts (research_agenda_id, prompt_type, prompt_text, is_default, user_id)
          VALUES (${agenda_id}, ${prompt_type}, ${prompt_text}, ${is_default}, ${user_id})
          RETURNING *
        `;

        response.body = JSON.stringify(result[0]);
        break;
      }

      case "PUT /agenda/{agenda_id}/prompts/{prompt_id}": {
        const agenda_id = event.pathParameters?.agenda_id;
        const prompt_id = event.pathParameters?.prompt_id;
        const body = JSON.parse(event.body || "{}");
        const { prompt_text, is_default } = body;

        if (!agenda_id || !prompt_id) {
          throw new Error("Missing agenda ID or prompt ID");
        }

        // Get user_id
        const userRow = await sqlConnection`
          SELECT user_id FROM users WHERE cognito_id = ${cognito_id}
        `;

        if (!userRow || userRow.length === 0) {
          throw new Error("User not found in users table");
        }

        const user_id = userRow[0].user_id;

        // Check if user is owner OR collaborator
        const accessCheck = await sqlConnection`
          SELECT ra.* FROM research_agenda ra
          LEFT JOIN agenda_collaborators ac ON ra.id_research_agenda = ac.research_agenda_id
          WHERE ra.id_research_agenda = ${agenda_id} 
          AND (ra.user_id = ${user_id} OR ac.user_id = ${user_id})
          LIMIT 1
        `;

        if (!accessCheck || accessCheck.length === 0) {
          throw new Error("Agenda not found or access denied");
        }

        const result = await sqlConnection`
          UPDATE research_agenda_prompts 
          SET prompt_text = ${prompt_text}, is_default = ${is_default}, updated_at = now()
          WHERE id_research_agenda_prompt = ${prompt_id} AND research_agenda_id = ${agenda_id} and user_id = ${user_id}
          RETURNING *
        `;

        response.body = JSON.stringify(result[0]);
        break;
      }

      case "DELETE /agenda/{agenda_id}/prompts/{prompt_id}": {
        const agenda_id = event.pathParameters?.agenda_id;
        const prompt_id = event.pathParameters?.prompt_id;

        if (!agenda_id || !prompt_id) {
          throw new Error("Missing agenda ID or prompt ID");
        }

        // Get user_id
        const userRow = await sqlConnection`
          SELECT user_id FROM users WHERE cognito_id = ${cognito_id}
        `;

        if (!userRow || userRow.length === 0) {
          throw new Error("User not found in users table");
        }

        const user_id = userRow[0].user_id;

        // Check if user is owner OR collaborator
        const accessCheck = await sqlConnection`
          SELECT ra.* FROM research_agenda ra
          LEFT JOIN agenda_collaborators ac ON ra.id_research_agenda = ac.research_agenda_id
          WHERE ra.id_research_agenda = ${agenda_id} 
          AND (ra.user_id = ${user_id} OR ac.user_id = ${user_id})
          LIMIT 1
        `;

        if (!accessCheck || accessCheck.length === 0) {
          throw new Error("Agenda not found or access denied");
        }

        await sqlConnection`
          DELETE FROM research_agenda_prompts 
          WHERE id_research_agenda_prompt = ${prompt_id} AND research_agenda_id = ${agenda_id} and user_id = ${user_id}
        `;

        response.body = JSON.stringify({
          message: "Prompt deleted successfully",
        });
        break;
      }

      default:
        throw new Error(`Unsupported route: "${pathData}"`);
    }
  } catch (error) {
    response.statusCode = 400;
    response.headers = {
      "Access-Control-Allow-Headers":
        "Content-Type,X-Amz-Date,Authorization,X-Api-Key,X-Amz-Security-Token",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "*",
    };
    response.body = JSON.stringify(error.message);
  }

  return response;
};
