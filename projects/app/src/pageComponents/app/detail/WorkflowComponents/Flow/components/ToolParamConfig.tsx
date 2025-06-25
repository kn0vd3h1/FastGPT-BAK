import React, { useMemo, useState } from 'react';
import type { FlowNodeInputItemType } from '@fastgpt/global/core/workflow/type/io';
import { useTranslation } from 'next-i18next';
import { NodeInputKeyEnum } from '@fastgpt/global/core/workflow/constants';
import MyIcon from '@fastgpt/web/components/common/Icon';
import { Box, Button, Flex, HStack, Input, ModalBody, ModalFooter } from '@chakra-ui/react';
import { useBoolean } from 'ahooks';
import MyModal from '@fastgpt/web/components/common/MyModal';
import FormLabel from '@fastgpt/web/components/common/MyBox/FormLabel';
import { useForm } from 'react-hook-form';
import QuestionTip from '@fastgpt/web/components/common/MyTooltip/QuestionTip';
import { useContextSelector } from 'use-context-selector';
import { WorkflowContext } from '../../context';
import IconButton from '@/pageComponents/account/team/OrgManage/IconButton';
import {
  SystemToolInputTypeEnum,
  SystemToolInputTypeMap
} from '@fastgpt/global/core/app/systemTool/constants';
import LeftRadio from '@fastgpt/web/components/common/Radio/LeftRadio';
import SecretInputModal, {
  type ToolParamsFormType
} from '@/pageComponents/app/plugin/SecretInputModal';

const ToolConfig = ({ nodeId, inputs }: { nodeId?: string; inputs?: FlowNodeInputItemType[] }) => {
  const { t } = useTranslation();
  const onChangeNode = useContextSelector(WorkflowContext, (v) => v.onChangeNode);
  const node = useContextSelector(WorkflowContext, (v) =>
    v.nodeList.find((item) => item.nodeId === nodeId)
  );

  const inputConfig = inputs?.find((item) => item.key === NodeInputKeyEnum.systemInputConfig);
  const inputList = inputConfig?.inputList;
  const [isOpen, { setTrue, setFalse }] = useBoolean(false);

  const activeButtonText = useMemo(() => {
    const val = inputConfig?.value as ToolParamsFormType;
    if (!val) {
      return t('workflow:tool_active_config');
    }

    return t('workflow:tool_active_config_type', {
      type: t(SystemToolInputTypeMap[val.type].text as any)
    });
  }, [inputConfig?.value, t]);

  const onSubmit = (data: ToolParamsFormType) => {
    if (!inputConfig) return;

    onChangeNode({
      nodeId: nodeId as string,
      type: 'updateInput',
      key: inputConfig.key,
      value: {
        ...inputConfig,
        value: data
      }
    });
    setFalse();
  };

  return nodeId && !!inputList && inputList.length > 0 ? (
    <>
      <Button
        variant={'whiteBase'}
        border={'base'}
        borderRadius={'md'}
        leftIcon={<Box w={'6px'} h={'6px'} bg={'primary.600'} borderRadius={'md'} />}
        onClick={setTrue}
      >
        {activeButtonText}
      </Button>
      {isOpen && (
        <SecretInputModal
          inputConfig={inputConfig}
          hasSystemSecret={node?.hasSystemSecret}
          secretCose={node?.currentCost}
          onClose={setFalse}
          onSubmit={onSubmit}
        />
      )}
    </>
  ) : null;
};

export default React.memo(ToolConfig);

export const ToolParamConfigModal = ({
  nodeId,
  onClose,
  inputConfig
}: {
  nodeId: string;
  onClose: () => void;
  inputConfig: FlowNodeInputItemType;
}) => {
  const { t } = useTranslation();
  const onChangeNode = useContextSelector(WorkflowContext, (v) => v.onChangeNode);
  const node = useContextSelector(WorkflowContext, (v) =>
    v.nodeList.find((item) => item.nodeId === nodeId)
  );
  const inputList = inputConfig.inputList || [];

  const [editIndex, setEditIndex] = useState<number>();

  const { getValues, setValue, watch, register, handleSubmit } = useForm<ToolParamsFormType>();
  const configType = watch('type');

  const onSubmit = (data: ToolParamsFormType) => {
    if (data.type !== SystemToolInputTypeEnum.manual) {
      delete data.value;
    }

    onChangeNode({
      nodeId,
      type: 'updateInput',
      key: inputConfig.key,
      value: {
        ...inputConfig,
        value: data
      }
    });
    onClose();
  };

  return (
    <MyModal
      isOpen
      iconSrc={'key'}
      iconColor={'primary.600'}
      title={t('workflow:tool_active_config')}
      onClose={onClose}
      w={'500px'}
    >
      <ModalBody pt={6}>
        <FormLabel mb={1}>{t('common:secret_key')}</FormLabel>

        <Box>
          <LeftRadio
            gap={2}
            defaultBg="white"
            activeBg="white"
            list={[
              ...(node?.hasSystemSecret
                ? [
                    {
                      title: t('app:system_secret'),
                      desc: t('app:tool_active_system_config_desc'),
                      value: SystemToolInputTypeEnum.system,
                      children:
                        configType === SystemToolInputTypeEnum.system ? (
                          <HStack>
                            <MyIcon name={'common/info'} w={'1.1rem'} color={'primary.600'} />
                            <Box fontSize={'sm'}>
                              {t('app:tool_active_system_config_price_desc', {
                                price: node?.currentCost || 0
                              })}
                            </Box>
                          </HStack>
                        ) : null
                    }
                  ]
                : []),
              {
                title: t('app:manual_secret'),
                desc: t('app:tool_active_manual_config_desc'),
                value: SystemToolInputTypeEnum.manual,
                children:
                  configType === SystemToolInputTypeEnum.manual ? (
                    <>
                      {inputList.map((item, i) => {
                        const inputKey = `value.${item.key}.value` as any;
                        const value = getValues(`value.${item.key}`);
                        const showInput = !!value?.value || !value?.secret || editIndex === i;

                        return (
                          <Box key={item.key} _notLast={{ mb: 5 }}>
                            <Flex alignItems={'center'}>
                              <FormLabel required={item.required} color={'myGray.600'}>
                                {t(item.label as any)}
                              </FormLabel>
                              {item.description && <QuestionTip label={item.description} />}
                            </Flex>
                            {item.inputType === 'string' && (
                              <Input
                                bg={'myGray.50'}
                                {...register(inputKey, {
                                  required: item.required
                                })}
                              />
                            )}
                            {item.inputType === 'secret' && (
                              <Flex alignItems={'center'}>
                                {showInput ? (
                                  <Input
                                    bg={'myGray.50'}
                                    {...register(inputKey, {
                                      required: item.required
                                    })}
                                  />
                                ) : (
                                  <>
                                    <Flex
                                      flex={1}
                                      borderRadius={'6px'}
                                      border={'0.5px solid'}
                                      borderColor={'primary.200'}
                                      bg={'primary.50'}
                                      h={8}
                                      px={3}
                                      alignItems={'center'}
                                      gap={1}
                                      mr={1}
                                    >
                                      <MyIcon name="checkCircle" w={'16px'} color={'primary.600'} />
                                      <Box
                                        fontSize={'sm'}
                                        fontWeight={'medium'}
                                        color={'primary.600'}
                                      >
                                        {t('common:had_auth_value')}
                                      </Box>
                                    </Flex>
                                    <IconButton name="edit" onClick={() => setEditIndex(i)} />
                                  </>
                                )}
                              </Flex>
                            )}
                          </Box>
                        );
                      })}
                    </>
                  ) : null
              }
            ]}
            value={configType}
            onChange={(e) => setValue('type', e)}
          />
        </Box>
      </ModalBody>
      <ModalFooter>
        <Button mr={4} variant={'whiteBase'} onClick={onClose}>
          {t('common:Cancel')}
        </Button>
        <Button variant={'primary'} onClick={handleSubmit(onSubmit)}>
          {t('common:Confirm')}
        </Button>
      </ModalFooter>
    </MyModal>
  );
};
