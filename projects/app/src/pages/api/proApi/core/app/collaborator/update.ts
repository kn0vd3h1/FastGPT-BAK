import type { NextApiRequest, NextApiResponse } from 'next';
import { jsonRes } from '@fastgpt/service/common/response';
import { authCert } from '@fastgpt/service/support/permission/auth/common';
import { MongoResourcePermission } from '@fastgpt/service/support/permission/schema';
import { MongoTeamMember } from '@fastgpt/service/support/user/team/teamMemberSchema';
import { MongoOrgModel } from '@fastgpt/service/support/permission/org/orgSchema';
import { MongoMemberGroupModel } from '@fastgpt/service/support/permission/memberGroup/memberGroupSchema';
import { PerResourceTypeEnum } from '@fastgpt/global/support/permission/constant';
import { mongoSessionRun } from '@fastgpt/service/common/mongo/sessionRun';
import { Types } from 'mongoose';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  try {
    // 权限验证 - 只有团队管理员或所有者可以更新协作者权限
    const { tmbId: currentTmbId, teamId: currentTeamId } = await authCert({ req, authToken: true });

    if (req.method === 'POST') {
      const { members, groups, orgs, permission, appId } = req.body;

      if (!appId) {
        return jsonRes(res, {
          code: 400,
          error: 'appId不能为空'
        });
      }

      if (!members && !groups && !orgs) {
        return jsonRes(res, {
          code: 400,
          error: '至少需要提供一个成员、组织或成员组列表'
        });
      }

      // 验证权限值（如果提供）
      if (permission !== undefined) {
        if (typeof permission !== 'number' || permission < 0) {
          return jsonRes(res, {
            code: 400,
            error: '权限值必须是有效的数字'
          });
        }
      }

      // 验证并过滤成员列表
      let validMembers: string[] = [];
      if (members && Array.isArray(members)) {
        if (members.length > 0) {
          const validMembersResult = await MongoTeamMember.find({
            _id: { $in: members.map((id) => new Types.ObjectId(id)) },
            teamId: currentTeamId,
            status: 'active'
          });
          validMembers = validMembersResult.map((member) => member._id.toString());
          const invalidMembers = members.filter((id) => !validMembers.includes(id));
          if (invalidMembers.length > 0) {
            console.log(
              `[App协作者更新] 忽略无效成员: ${invalidMembers.join(', ')} - 不存在或不属于当前团队`
            );
          }
        }
      }

      // 验证并过滤组织列表
      let validOrgs: string[] = [];
      if (orgs && Array.isArray(orgs)) {
        if (orgs.length > 0) {
          const validOrgsResult = await MongoOrgModel.find({
            _id: { $in: orgs.map((id) => new Types.ObjectId(id)) },
            teamId: currentTeamId
          });
          validOrgs = validOrgsResult.map((org) => org._id.toString());
          const invalidOrgs = orgs.filter((id) => !validOrgs.includes(id));
          if (invalidOrgs.length > 0) {
            console.log(
              `[App协作者更新] 忽略无效组织: ${invalidOrgs.join(', ')} - 不存在或不属于当前团队`
            );
          }
        }
      }

      // 验证并过滤成员组列表
      let validGroups: string[] = [];
      if (groups && Array.isArray(groups)) {
        if (groups.length > 0) {
          const validGroupsResult = await MongoMemberGroupModel.find({
            _id: { $in: groups.map((id) => new Types.ObjectId(id)) },
            teamId: currentTeamId
          });
          validGroups = validGroupsResult.map((group) => group._id.toString());
          const invalidGroups = groups.filter((id) => !validGroups.includes(id));
          if (invalidGroups.length > 0) {
            console.log(
              `[App协作者更新] 忽略无效成员组: ${invalidGroups.join(', ')} - 不存在或不属于当前团队`
            );
          }
        }
      }

      // 使用事务更新协作者权限
      await mongoSessionRun(async (session) => {
        // 删除当前app的所有协作者权限
        await MongoResourcePermission.deleteMany(
          {
            resourceType: PerResourceTypeEnum.app,
            teamId: new Types.ObjectId(currentTeamId),
            resourceId: new Types.ObjectId(appId)
          },
          { session }
        );

        // 创建新的协作者权限记录
        const permissionRecords = [];

        // 添加成员权限
        if (validMembers.length > 0) {
          for (const memberId of validMembers) {
            permissionRecords.push({
              teamId: new Types.ObjectId(currentTeamId),
              tmbId: new Types.ObjectId(memberId),
              resourceType: PerResourceTypeEnum.app,
              permission: permission || 4, // 默认读取权限
              resourceId: new Types.ObjectId(appId)
            });
          }
        }

        // 添加组织权限
        if (validOrgs.length > 0) {
          for (const orgId of validOrgs) {
            permissionRecords.push({
              teamId: new Types.ObjectId(currentTeamId),
              orgId: new Types.ObjectId(orgId),
              resourceType: PerResourceTypeEnum.app,
              permission: permission || 4, // 默认读取权限
              resourceId: new Types.ObjectId(appId)
            });
          }
        }

        // 添加成员组权限
        if (validGroups.length > 0) {
          for (const groupId of validGroups) {
            permissionRecords.push({
              teamId: new Types.ObjectId(currentTeamId),
              groupId: new Types.ObjectId(groupId),
              resourceType: PerResourceTypeEnum.app,
              permission: permission || 4, // 默认读取权限
              resourceId: new Types.ObjectId(appId)
            });
          }
        }

        // 批量插入权限记录
        if (permissionRecords.length > 0) {
          await MongoResourcePermission.insertMany(permissionRecords, { session });
        }
      });

      // 统计更新结果
      const updateStats = {
        members: validMembers.length,
        groups: validGroups.length,
        orgs: validOrgs.length,
        total: validMembers.length + validGroups.length + validOrgs.length,
        ignored: {
          members: (members?.length || 0) - validMembers.length,
          groups: (groups?.length || 0) - validGroups.length,
          orgs: (orgs?.length || 0) - validOrgs.length
        }
      };

      jsonRes(res, {
        data: {
          appId,
          ...updateStats,
          permission: permission || 4,
          updateTime: new Date()
        },
        message: 'App协作者权限更新成功'
      });
    } else {
      jsonRes(res, {
        code: 405,
        error: 'Method not allowed'
      });
    }
  } catch (error) {
    console.error('更新App协作者权限失败:', error);
    jsonRes(res, {
      code: 500,
      error: '更新失败'
    });
  }
}
