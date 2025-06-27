import type { NextApiRequest, NextApiResponse } from 'next';
import { jsonRes } from '@fastgpt/service/common/response';
import { authCert } from '@fastgpt/service/support/permission/auth/common';
import { MongoTeamMember } from '@fastgpt/service/support/user/team/teamMemberSchema';
import { MongoUser } from '@fastgpt/service/support/user/schema';
import { MongoTeam } from '@fastgpt/service/support/user/team/teamSchema';
import { MongoOrgMemberModel } from '@fastgpt/service/support/permission/org/orgMemberSchema';
import { MongoOrgModel } from '@fastgpt/service/support/permission/org/orgSchema';
import { Types } from 'mongoose';
import {
  TeamMemberRoleEnum,
  TeamMemberStatusEnum
} from '@fastgpt/global/support/user/team/constant';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  try {
    // 权限验证
    const { tmbId, teamId } = await authCert({ req, authToken: true });

    if (req.method === 'POST') {
      const {
        page = 1,
        pageSize = 20,
        status,
        searchKey,
        withOrgs = false,
        withPermission = false
      } = req.body;

      // 分页查询
      const skip = (Number(page) - 1) * Number(pageSize);
      const limit = Number(pageSize);

      // 构建基础查询条件
      const baseMatch: any = {};

      // 新增 teamId 过滤
      if (req.body.teamId) {
        baseMatch.teamId = new Types.ObjectId(req.body.teamId);
      }

      if (status) {
        baseMatch.status = status;
      }

      // 搜索条件
      if (searchKey) {
        baseMatch.$or = [
          { name: { $regex: searchKey, $options: 'i' } },
          { userId: { $regex: searchKey, $options: 'i' } }
        ];
      }

      // 构建聚合管道
      const pipeline: any[] = [
        { $match: baseMatch },
        {
          $lookup: {
            from: 'users',
            localField: 'userId',
            foreignField: '_id',
            as: 'userInfo'
          }
        },
        {
          $lookup: {
            from: 'teams',
            localField: 'teamId',
            foreignField: '_id',
            as: 'teamInfo'
          }
        },
        {
          $unwind: {
            path: '$userInfo',
            preserveNullAndEmptyArrays: true
          }
        },
        {
          $unwind: {
            path: '$teamInfo',
            preserveNullAndEmptyArrays: true
          }
        },
        {
          $project: {
            tmbId: '$_id',
            userId: '$userId',
            username: '$userInfo.username',
            memberName: '$name',
            avatar: { $ifNull: ['$avatar', '$userInfo.avatar'] },
            teamId: '$teamId',
            teamName: '$teamInfo.name',
            role: '$role',
            status: '$status',
            createTime: '$createTime',
            updateTime: '$updateTime',
            // 权限信息
            permission: withPermission
              ? {
                  hasManagePer: { $eq: ['$role', TeamMemberRoleEnum.owner] },
                  isOwner: { $eq: ['$role', TeamMemberRoleEnum.owner] }
                }
              : undefined
          }
        },
        { $sort: { createTime: -1 } },
        { $skip: skip },
        { $limit: limit }
      ];

      const [members, total] = await Promise.all([
        MongoTeamMember.aggregate(pipeline),
        MongoTeamMember.countDocuments(baseMatch)
      ]);

      // 如果需要组织信息，为每个成员查询其所属的组织
      let membersWithOrgs = members;
      if (withOrgs) {
        membersWithOrgs = await Promise.all(
          members.map(async (member) => {
            // 查询该成员所属的组织
            const orgMembers = await MongoOrgMemberModel.find({
              tmbId: member.tmbId
            }).lean();

            // 获取组织详细信息并构建路径
            const orgPaths = await Promise.all(
              orgMembers.map(async (orgMember) => {
                const org = await MongoOrgModel.findById(orgMember.orgId).lean();
                if (!org) return null;

                // 构建组织路径，格式如 "/部门1" 或 "/部门1/子部门2"
                let path = `/${org.name}`;

                // 如果有父路径，需要构建完整路径
                if (org.path) {
                  // 查询所有父组织
                  const pathParts = org.path.split('/').filter(Boolean);
                  const parentOrgs = await MongoOrgModel.find({
                    pathId: { $in: pathParts }
                  }).lean();

                  // 构建完整路径
                  const fullPath = parentOrgs
                    .sort((a, b) => a.path.length - b.path.length)
                    .map((parent) => `/${parent.name}`)
                    .join('');

                  path = fullPath + `/${org.name}`;
                }

                return path;
              })
            );

            return {
              ...member,
              orgs: orgPaths.filter(Boolean) // 过滤掉 null 值
            };
          })
        );
      }

      // 格式化返回数据
      const formattedMembers = membersWithOrgs.map((member) => ({
        tmbId: member.tmbId,
        userId: member.userId,
        username: member.username,
        memberName: member.memberName,
        avatar: member.avatar || '/icon/human.svg',
        teamId: member.teamId,
        teamName: member.teamName || '未知团队',
        role: member.role,
        status: member.status,
        createTime: member.createTime,
        updateTime: member.updateTime,
        orgs: withOrgs ? member.orgs || [] : [],
        permission: member.permission || {
          hasManagePer: member.role === TeamMemberRoleEnum.owner,
          isOwner: member.role === TeamMemberRoleEnum.owner
        }
      }));

      jsonRes(res, {
        data: {
          list: formattedMembers,
          total,
          page: Number(page),
          pageSize: Number(pageSize)
        }
      });
    } else {
      jsonRes(res, {
        code: 405,
        error: 'Method not allowed'
      });
    }
  } catch (error) {
    console.error('获取团队成员列表失败:', error);
    jsonRes(res, {
      code: 500,
      error
    });
  }
}
