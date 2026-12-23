/**
 * A tiny GitHub REST API client built on fetch. No third-party dependencies.
 * The token is only ever sent in the Authorization header.
 */

export class GitHubApiError extends Error {
  constructor(message, { status = 0, data = null } = {}) {
    super(message);
    this.name = 'GitHubApiError';
    this.status = status;
    this.data = data;
  }
}

const API_VERSION = '2022-11-28';
const DEFAULT_TIMEOUT_MS = 30_000;

export function createGitHubClient({
  token,
  repository,
  apiUrl = process.env.GITHUB_API_URL || 'https://api.github.com',
  fetchImpl = fetch,
}) {
  if (!token) throw new Error('缺少 GITHUB_TOKEN。');
  if (!repository || !repository.includes('/')) throw new Error('缺少 GITHUB_REPOSITORY。');

  function endpoint(apiPath) {
    if (/^https?:\/\//.test(apiPath)) return apiPath;
    return `${apiUrl.replace(/\/$/, '')}${apiPath}`;
  }

  async function request(apiPath, { method = 'GET', body, allowStatus = [] } = {}) {
    const response = await fetchImpl(endpoint(apiPath), {
      method,
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token}`,
        'X-GitHub-Api-Version': API_VERSION,
        'User-Agent': 'innovation-board-bot',
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(DEFAULT_TIMEOUT_MS),
    });

    const text = await response.text();
    let data = null;
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = text;
      }
    }

    if (response.ok || allowStatus.includes(response.status)) {
      return { status: response.status, data };
    }
    throw new GitHubApiError(
      `GitHub API ${method} ${apiPath} 返回 ${response.status}`,
      { status: response.status, data },
    );
  }

  const repoPath = `/repos/${repository}`;

  return {
    request,

    async getIssue(number) {
      const { data } = await request(`${repoPath}/issues/${number}`);
      return data;
    },

    async listComments(number) {
      const comments = [];
      for (let page = 1; page <= 20; page += 1) {
        const { data } = await request(
          `${repoPath}/issues/${number}/comments?per_page=100&page=${page}`,
        );
        if (!Array.isArray(data) || data.length === 0) break;
        comments.push(...data);
        if (data.length < 100) break;
      }
      return comments;
    },

    async createComment(number, body) {
      const { data } = await request(`${repoPath}/issues/${number}/comments`, {
        method: 'POST',
        body: { body },
      });
      return data;
    },

    async updateComment(commentId, body) {
      const { data } = await request(`${repoPath}/issues/comments/${commentId}`, {
        method: 'PATCH',
        body: { body },
      });
      return data;
    },

    async addLabels(number, labels) {
      const { data } = await request(`${repoPath}/issues/${number}/labels`, {
        method: 'POST',
        body: { labels },
      });
      return data;
    },

    async removeLabel(number, label) {
      const { status } = await request(
        `${repoPath}/issues/${number}/labels/${encodeURIComponent(label)}`,
        { method: 'DELETE', allowStatus: [404] },
      );
      return status;
    },

    async ensureLabels(definitions) {
      for (const label of definitions) {
        let exists = false;
        try {
          const { status } = await request(
            `${repoPath}/labels/${encodeURIComponent(label.name)}`,
            { allowStatus: [404] },
          );
          exists = status !== 404;
        } catch (error) {
          // A 403 here should not stop the whole acceptance flow; adding the
          // label later will surface a useful error if it is not permitted.
          if (error.status === 403) exists = true;
          else throw error;
        }
        if (exists) continue;

        try {
          await request(`${repoPath}/labels`, {
            method: 'POST',
            body: {
              name: label.name,
              color: label.color,
              description: label.description,
            },
          });
        } catch (error) {
          if (error.status !== 422) throw error; // 422: already exists (race)
        }
      }
    },

    async closeIssue(number, stateReason = 'completed') {
      const { data } = await request(`${repoPath}/issues/${number}`, {
        method: 'PATCH',
        body: { state: 'closed', state_reason: stateReason },
      });
      return data;
    },

    async reopenIssue(number) {
      const { data } = await request(`${repoPath}/issues/${number}`, {
        method: 'PATCH',
        body: { state: 'open' },
      });
      return data;
    },

    async getRepo(fullName) {
      try {
        const { data } = await request(`/repos/${fullName}`);
        return data;
      } catch (error) {
        if (error.status === 404) return null;
        throw error;
      }
    },

    async getUser(login) {
      try {
        const { data } = await request(`/users/${encodeURIComponent(login)}`);
        return data;
      } catch (error) {
        if (error.status === 404) return null;
        throw error;
      }
    },

    async getPages() {
      try {
        const { data } = await request(`${repoPath}/pages`);
        return data;
      } catch (error) {
        // 404: Pages is not enabled. 403: the token cannot read Pages settings.
        if (error.status === 404 || error.status === 403) return null;
        throw error;
      }
    },

    async isPublicOrgMember(org, username) {
      try {
        const { status } = await request(
          `/orgs/${encodeURIComponent(org)}/public_members/${encodeURIComponent(username)}`,
          { allowStatus: [404] },
        );
        return status === 204;
      } catch (error) {
        if (error.status === 404) return false;
        throw error;
      }
    },

    async dispatchWorkflow(workflowFile, ref) {
      const { status } = await request(
        `${repoPath}/actions/workflows/${encodeURIComponent(workflowFile)}/dispatches`,
        { method: 'POST', body: { ref } },
      );
      return status;
    },
  };
}
