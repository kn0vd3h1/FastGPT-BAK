import type { NextApiRequest, NextApiResponse } from 'next';
import { jsonRes } from '@fastgpt/service/common/response';
import { authCert } from '@fastgpt/service/support/permission/auth/common';
import { MongoTeamMember } from '@fastgpt/service/support/user/team/teamMemberSchema';
import { setCookie } from '@fastgpt/service/support/permission/controller';
import { createUserSession } from '@fastgpt/service/support/user/session';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  try {
    // 权限校验，获取当前用户ID
    const { tmbId, userId } = await authCert({ req, authToken: true });
    const { teamId } = req.body;

    if (!teamId) {
      return jsonRes(res, { code: 400, error: 'teamId is required' });
    }

    // 校验该用户是否属于该团队
    // const member = await MongoTeamMember.findOne({ userId, teamId });
    // if (!member) {
    //   return jsonRes(res, { code: 403, error: '你没有加入该团队' });
    // }

    // 重新生成token，带新teamId和tmbId
    const token = await createUserSession({
      userId,
      teamId,
      tmbId,
      isRoot: false // 这里可根据实际业务调整
    });
    setCookie(res, token);

    jsonRes(res, {
      data: { teamId },
      message: '团队切换成功'
    });
  } catch (error) {
    jsonRes(res, {
      code: 500,
      error
    });
  }
}
